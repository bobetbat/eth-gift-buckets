import "server-only";
import { type Address, type Hex, createPublicClient, createWalletClient, http, isHex, parseGwei } from "viem";
import { nonceManager, privateKeyToAccount } from "viem/accounts";
import { giftBucketsAbi } from "./abi";
import { chain, contractAddress, isConfigured, rpcUrl } from "./config";
import { contractErrorName } from "./errors";

/**
 * Stops a hostile recipient contract from burning the fee balance. ETH claims measured on Sepolia use up to
 * 571,000 gas, because new storage costs far more there than on mainnet today.
 */
const MAX_GAS = BigInt(1_000_000);

export type RelayResult = { hash: Hex } | { error: string; status: number };

const inFlight = new Set<string>();

function setup() {
  const key = process.env.RELAYER_PRIVATE_KEY;
  if (!isConfigured || !key || !isHex(key) || key.length !== 66) return undefined;
  const transport = http(process.env.RELAYER_RPC_URL || rpcUrl);
  const account = privateKeyToAccount(key, { nonceManager });
  return {
    account,
    reader: createPublicClient({ chain, transport }),
    wallet: createWalletClient({ chain, transport, account }),
  };
}
let clients: ReturnType<typeof setup>;

/** Only buckets from these creators get free claims. "*" is for local testing. */
function sponsors(creator: Address): boolean {
  const allowed = (process.env.RELAYER_CREATORS ?? "").split(",").map((a) => a.trim().toLowerCase());
  return allowed.includes(creator.toLowerCase()) || (chain.id === 31337 && allowed.includes("*"));
}

export async function relayClaim(bucketId: bigint, recipient: Address, signature: Hex): Promise<RelayResult> {
  clients ??= setup();
  if (!clients) return { error: "RelayerUnavailable", status: 503 };
  const { account, reader, wallet } = clients;

  const lock = `${bucketId}:${recipient.toLowerCase()}`;
  if (inFlight.has(lock)) return { error: "InProgress", status: 409 };
  inFlight.add(lock);
  try {
    const call = {
      address: contractAddress,
      abi: giftBucketsAbi,
      functionName: "claim",
      args: [bucketId, recipient, signature],
      account,
    } as const;

    const bucket = await reader.readContract({ ...call, functionName: "getBucket", args: [bucketId] });
    if (!sponsors(bucket.creator)) return { error: "RelayerUnavailable", status: 503 };

    await reader.simulateContract(call); // a bad claim fails here and costs nothing
    const [gas, fees] = await Promise.all([reader.estimateContractGas(call), reader.estimateFeesPerGas()]);
    if (gas > MAX_GAS) return { error: "InvalidRecipient", status: 400 };
    if (fees.maxFeePerGas > parseGwei(process.env.RELAYER_MAX_FEE_GWEI || "20"))
      return { error: "RelayerUnavailable", status: 503 };

    const hash = await wallet.writeContract({ ...call, ...fees, gas: (gas * BigInt(12)) / BigInt(10) });
    await reader.waitForTransactionReceipt({ hash, timeout: 20_000 }).catch(() => undefined); // the page keeps waiting
    return { hash };
  } catch (error) {
    const name = contractErrorName(error);
    if (name) return { error: name, status: 400 };
    console.error("relay failed", error instanceof Error ? error.message.split("\n")[0] : "unknown error");
    return { error: "RelayerUnavailable", status: 503 };
  } finally {
    inFlight.delete(lock);
  }
}
