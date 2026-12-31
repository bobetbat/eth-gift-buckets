import {
  type Address,
  BaseError,
  ContractFunctionRevertedError,
  type Hash,
  type Hex,
  HttpRequestError,
  InsufficientFundsError,
  type LocalAccount,
  type PublicClient,
  TimeoutError,
  encodeFunctionData,
  keccak256,
  parseGwei,
} from "viem";
import type { Config } from "wagmi";
import { getPublicClient } from "wagmi/actions";
import { chain } from "./config";
import { AppError, contractErrorName } from "./errors";
import { contract } from "./hooks";
import { confirmed } from "./tx";

/**
 * Gas set aside per claim. Mainnet claims use far less today, but Sepolia already charges up to 571,000 for one.
 * Buckets can stay open for a long time, so every network reserves enough for the higher price.
 */
const CLAIM_GAS = BigInt(800_000);
const MIN_FEE = parseGwei("0.1");
/** Some servers suggest a tip of almost nothing, which gives block builders no reason to include the claim. */
const MIN_TIP = parseGwei("0.02");
const POLL = 2_000;
/** About three blocks without progress means the next transaction in line is priced too low. */
const STUCK_AFTER = 36_000;
const GIVE_UP_AFTER = 300_000;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const smaller = (a: bigint, b: bigint) => (a < b ? a : b);
const larger = (a: bigint, b: bigint) => (a > b ? a : b);
/** Nodes only replace a waiting transaction when both of its fees rise by at least a tenth. */
const raise = (fee: bigint, times: number) => (fee * BigInt(5) ** BigInt(times)) / BigInt(4) ** BigInt(times);

/** Reserve for one claim: three times today's price, so gifts still work if the network gets busier. */
export async function claimFeeReserve(config: Config): Promise<bigint> {
  const { maxFeePerGas } = await getPublicClient(config, { chainId: chain.id })!.estimateFeesPerGas();
  return CLAIM_GAS * larger(maxFeePerGas * BigInt(3), MIN_FEE);
}

async function currentFees(client: PublicClient) {
  const fees = await client.estimateFeesPerGas();
  const tip = larger(fees.maxPriorityFeePerGas, MIN_TIP);
  return { tip, price: fees.maxFeePerGas - fees.maxPriorityFeePerGas + tip };
}

/** Signs and sends from the claim key. The hash is reported first, so a lost reply is never mistaken for a failure. */
async function send(
  client: PublicClient,
  account: LocalAccount,
  tx: { to: Address; data?: Hex; value?: bigint; gas: bigint; nonce: number; price: bigint; tip: bigint },
  onSigned?: (hash: Hash) => void,
): Promise<Hash> {
  const { price, tip, ...rest } = tx;
  const serializedTransaction = await account.signTransaction({
    ...rest,
    type: "eip1559",
    chainId: chain.id,
    maxFeePerGas: price,
    maxPriorityFeePerGas: smaller(tip, price),
  });
  const hash = keccak256(serializedTransaction);
  onSigned?.(hash);
  try {
    await client.sendRawTransaction({ serializedTransaction });
  } catch (error) {
    if (!mayHaveArrived(error)) throw error;
  }
  return hash;
}

const causedBy = (error: unknown, ...types: (abstract new (...args: never[]) => Error)[]) =>
  error instanceof BaseError && Boolean(error.walk((e) => types.some((type) => e instanceof type)));
const mayHaveArrived = (error: unknown) =>
  causedBy(error, HttpRequestError, TimeoutError) || (error instanceof Error && /already known/i.test(error.message));

export type ClaimResult = { paid: true; hash?: Hash } | { paid: false; reason: "empty" | "slow" };

/**
 * Submits a claim from the bucket's own claim key, which the creator funded. It is not paid when the reserve is too
 * low ("empty") or when it is still waiting after five minutes ("slow"), and then it may yet arrive. Success is read from the contract, so it holds however the claim got there.
 *
 * Everyone claiming shares this key and its transaction order. A new claim joins the end of the line. If the line
 * stops moving, the first place is sent again with a higher fee, so one low-priced claim cannot block the rest.
 */
export async function claimFromReserve(
  config: Config,
  account: LocalAccount,
  args: readonly [bigint, Address, Hex],
): Promise<ClaimResult> {
  const client = getPublicClient(config, { chainId: chain.id })!;
  const { address } = account;
  const [bucketId, recipient] = args;
  const call = { ...contract, functionName: "claim", args } as const;
  const data = encodeFunctionData(call);
  const deadline = Date.now() + GIVE_UP_AFTER;
  let sent: { hash: Hash; nonce: number }[] = [];
  let line = -1; // nonce of the first transaction still waiting
  let movedAt = 0;
  let raises = 0;
  let failures = 0;

  const hasClaimed = () =>
    client.readContract({ ...contract, functionName: "hasClaimed", args: [bucketId, recipient] });
  const landed = async (): Promise<ClaimResult> => {
    for (const { hash } of sent.toReversed()) {
      const receipt = await client.getTransactionReceipt({ hash }).catch(() => undefined);
      if (receipt?.status === "success") return { paid: true, hash };
    }
    return { paid: true };
  };

  for (; Date.now() < deadline; await wait(POLL + Math.random() * 500)) {
    try {
      const [claimed, latest, pending] = await Promise.all([
        hasClaimed(),
        client.getTransactionCount({ address }),
        client.getTransactionCount({ address, blockTag: "pending" }),
      ]);
      if (claimed) return await landed();
      if (latest > line) {
        line = latest;
        movedAt = Date.now();
        raises = 0;
      }
      const waiting = sent.some(({ nonce }) => nonce >= line);
      const stuck = (waiting || pending > line) && Date.now() - movedAt > STUCK_AFTER;
      if (waiting && !stuck) continue;

      const [balance, bucket, fees] = await Promise.all([
        client.getBalance({ address }),
        client.readContract({ ...contract, functionName: "getBucket", args: [bucketId] }),
        currentFees(client),
      ]);
      // Estimated without a sender: servers refuse estimates from a wallet that cannot pay. It also stops here, at no
      // cost, when the claim cannot succeed.
      const gas = ((await client.estimateContractGas(call)) * BigInt(12)) / BigInt(10);
      failures = 0;
      const affordable = balance / gas;
      if (affordable < fees.price) {
        if (waiting) continue;
        // Servers can lag, so ask once more before telling someone who may have been paid to pay a fee.
        return (await hasClaimed()) ? await landed() : { paid: false, reason: "empty" };
      }
      if (stuck) raises++;
      // The network only charges its going rate, so offer up to five times that, within this claim's share.
      const claimsLeft = BigInt(Math.max(bucket.giftCount - bucket.claimedCount, 1));
      const offer = larger(smaller(fees.price * BigInt(5), affordable / claimsLeft), fees.price);
      const nonce = stuck ? line : Math.max(pending, line);
      try {
        await send(
          client,
          account,
          {
            to: contract.address,
            data,
            gas,
            nonce,
            price: smaller(raise(offer, raises), affordable),
            tip: raise(fees.tip, raises),
          },
          (hash) => sent.push({ hash, nonce }),
        );
        movedAt = Date.now();
      } catch (error) {
        sent = sent.slice(0, -1); // refused outright, so it is not waiting anywhere
        if (causedBy(error, InsufficientFundsError) && !waiting && pending <= line)
          return { paid: false, reason: "empty" };
        // Otherwise someone else took this place, or a higher fee is needed. Look again.
      }
    } catch (error) {
      if (contractErrorName(error) === "AlreadyClaimed") return await landed();
      if (causedBy(error, ContractFunctionRevertedError)) throw error;
      // The connection dropped or the server is busy. Ask again, but do not keep someone waiting for nothing.
      if (!sent.length && ++failures >= 5) throw error;
    }
  }
  return { paid: false, reason: "slow" };
}

/** Sends what is left of the fee reserve back to the creator. */
export async function returnReserve(config: Config, account: LocalAccount, creator: Address): Promise<void> {
  const client = getPublicClient(config, { chainId: chain.id })!;
  const { address } = account;
  const [balance, fees, gas, nonce] = await Promise.all([
    client.getBalance({ address }),
    currentFees(client),
    client.estimateGas({ account: address, to: creator, value: BigInt(1) }),
    client.getTransactionCount({ address }), // takes the place of anything still waiting; no claims are left to block
  ]);
  const price = fees.price * BigInt(2);
  const value = balance - gas * price;
  if (value <= BigInt(0)) throw new AppError("What is left is less than the network fee to send it.");
  await confirmed(config, await send(client, account, { to: creator, value, gas, nonce, price, tip: fees.tip }));
}
