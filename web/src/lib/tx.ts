import { type Hash, type TransactionReceipt, parseEventLogs } from "viem";
import type { Config } from "wagmi";
import { getPublicClient, readContract } from "wagmi/actions";
import { giftBucketsAbi } from "./abi";
import { chain } from "./config";
import { AppError } from "./errors";
import { contract } from "./hooks";
import type { Payment } from "./session";

/** The transaction was sent, but its result is not known. Sending it again could pay twice. */
export class Unconfirmed extends AppError {
  constructor() {
    super("Your transaction was sent, but we could not confirm it yet. Check your wallet's activity before you try again.");
  }
}

/** Waits for a transaction that was already sent. Throws `Unconfirmed` when the outcome is unknown. */
export async function confirmed(config: Config, hash: Hash): Promise<TransactionReceipt> {
  let cancelled = false;
  let receipt: TransactionReceipt;
  try {
    receipt = await getPublicClient(config, { chainId: chain.id })!.waitForTransactionReceipt({
      hash,
      // Wallets can replace a transaction. "repriced" is the same one with a higher fee; anything else is not ours.
      onReplaced: ({ reason }) => (cancelled = reason !== "repriced"),
    });
  } catch {
    throw new Unconfirmed();
  }
  if (cancelled) throw new AppError("That transaction was cancelled in your wallet.");
  if (receipt.status !== "success") throw new AppError("The network rejected that transaction. Please try again.");
  return receipt;
}

/**
 * The bucket that a payment created. Throws `Unconfirmed` while that is unknown, and another error once it is certain
 * that no bucket was made. Every bucket has its own claim key, so the contract can answer when a receipt is missing.
 */
export async function bucketFrom(config: Config, { creator, claimKey, hash }: Payment): Promise<bigint> {
  let failure: unknown = new Unconfirmed();
  if (hash) {
    try {
      const { logs } = await confirmed(config, hash);
      const created = parseEventLogs({ abi: giftBucketsAbi, eventName: "BucketCreated", logs });
      const ours = created.find(({ args }) => args.claimKey === claimKey);
      if (ours) return ours.args.bucketId;
    } catch (error) {
      failure = error;
    }
  }
  try {
    const ids = await readContract(config, { ...contract, functionName: "bucketIdsOf", args: [creator] });
    for (const id of ids.slice(-5).toReversed()) {
      const bucket = await readContract(config, { ...contract, functionName: "getBucket", args: [id] });
      if (bucket.claimKey === claimKey) return id;
    }
  } catch {
    // Unreachable for now. What the receipt said still stands.
  }
  throw failure;
}
