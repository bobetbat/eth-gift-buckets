import {
  type Address,
  BaseError,
  type Hash,
  type Hex,
  InsufficientFundsError,
  type LocalAccount,
  createWalletClient,
  http,
  parseGwei,
} from "viem";
import type { Config } from "wagmi";
import { getPublicClient } from "wagmi/actions";
import { chain, rpcUrl } from "./config";
import { AppError } from "./errors";
import { contract } from "./hooks";

/**
 * Gas set aside per claim. ETH claims measured on Sepolia use up to 571,000 because new storage costs far more
 * there than on mainnet today. Measure again before a mainnet launch.
 */
const CLAIM_GAS = BigInt(chain.id === 11155111 ? 800_000 : 250_000);
const MIN_FEE = parseGwei("0.1");
const ZERO = BigInt(0);

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const retryable = (error: unknown) =>
  error instanceof Error && /nonce|underpriced|already known|replacement|timed out/i.test(error.message);

/** Reserve for one claim: three times today's price, so gifts still work if the network gets busier. */
export async function claimFeeReserve(config: Config): Promise<bigint> {
  const { maxFeePerGas } = await getPublicClient(config, { chainId: chain.id })!.estimateFeesPerGas();
  const price = maxFeePerGas * BigInt(3);
  return CLAIM_GAS * (price > MIN_FEE ? price : MIN_FEE);
}

const walletFor = (account: LocalAccount) => createWalletClient({ account, chain, transport: http(rpcUrl) });

/**
 * Submits a claim from the bucket's own claim key, which the creator funded. Returns undefined when its fee
 * reserve is too low. People can claim at the same moment with the same key, so transaction clashes are retried.
 */
export async function claimFromReserve(
  config: Config,
  account: LocalAccount,
  args: readonly [bigint, Address, Hex],
): Promise<Hash | undefined> {
  const client = getPublicClient(config, { chainId: chain.id })!;
  const [bucketId, recipient] = args;
  const wallet = walletFor(account);
  const call = { ...contract, functionName: "claim", args, account } as const;
  let sent: Hash | undefined;

  for (let attempt = 0; attempt < 8; attempt++) {
    if (sent && (await client.readContract({ ...contract, functionName: "hasClaimed", args: [bucketId, recipient] })))
      return sent;
    await client.simulateContract(call); // a claim that cannot succeed stops here and costs nothing
    const [gas, fees, balance, nonce] = await Promise.all([
      client.estimateContractGas(call),
      client.estimateFeesPerGas(),
      client.getBalance({ address: account.address }),
      client.getTransactionCount({ address: account.address, blockTag: "pending" }),
    ]);
    const limit = (gas * BigInt(12)) / BigInt(10);
    if (balance < limit * fees.maxFeePerGas) return undefined;
    try {
      sent = await wallet.writeContract({ ...call, ...fees, gas: limit, nonce });
      const receipt = await client.waitForTransactionReceipt({ hash: sent, timeout: 90_000 });
      if (receipt.status === "success" && receipt.transactionHash === sent) return sent;
    } catch (error) {
      if (error instanceof BaseError && error.walk((e) => e instanceof InsufficientFundsError)) return undefined;
      if (!retryable(error)) throw error;
    }
    await wait(1_000 + Math.random() * 2_000);
  }
  throw new AppError("The network is busy. Wait a minute, then try again.");
}

/** Sends what is left of the fee reserve back to the creator. */
export async function returnReserve(config: Config, account: LocalAccount, creator: Address): Promise<void> {
  const client = getPublicClient(config, { chainId: chain.id })!;
  const [balance, fees, gas] = await Promise.all([
    client.getBalance({ address: account.address }),
    client.estimateFeesPerGas(),
    client.estimateGas({ account: account.address, to: creator, value: BigInt(1) }),
  ]);
  const value = balance - gas * fees.maxFeePerGas;
  if (value <= ZERO) throw new AppError("What is left is less than the network fee to send it.");
  const hash = await walletFor(account).sendTransaction({ to: creator, value, gas, ...fees });
  const receipt = await client.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new AppError("The network rejected that transaction. Please try again.");
}
