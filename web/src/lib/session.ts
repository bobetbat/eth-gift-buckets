import type { Address, Hash } from "viem";
import { contractAddress } from "./config";

// Kept for this browser tab only, so the creator can share the password right after creating the bucket.
const key = (id: bigint) => `gift-password:${contractAddress}:${id}`;

export function rememberPassword(id: bigint, password: string) {
  try {
    sessionStorage.setItem(key(id), password);
  } catch {
    // Storage can be blocked. The creator has already confirmed they saved it.
  }
}

export function recallPassword(id: bigint): string | null {
  try {
    return sessionStorage.getItem(key(id));
  } catch {
    return null;
  }
}

/** A bucket payment that went to the wallet. Kept until its outcome is known, so it is never paid twice. */
export type Payment = { creator: Address; claimKey: Address; password: string; hash?: Hash };
const paymentKey = `gift-payment:${contractAddress}`;

export function rememberPayment(payment: Payment | undefined) {
  try {
    if (payment) sessionStorage.setItem(paymentKey, JSON.stringify(payment));
    else sessionStorage.removeItem(paymentKey);
  } catch {
    // Storage can be blocked. The page still keeps the payment while it stays open.
  }
}

export function recallPayment(creator: Address | undefined): Payment | undefined {
  try {
    const payment = JSON.parse(sessionStorage.getItem(paymentKey) ?? "null") as Payment | null;
    return payment && payment.creator === creator ? payment : undefined;
  } catch {
    return undefined;
  }
}
