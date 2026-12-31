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
export type Payment = { creator: Address; claimKey: Address; password?: string; hash?: Hash };
// Every tab has to know about the payment, one per wallet. The password stays in its own tab, filed under the claim key
// it belongs to, so it can never be shown for another tab's bucket.
const paymentKey = (creator: Address) => `gift-payment:${contractAddress}:${creator}`;
const paymentPasswordKey = (claimKey: Address) => `gift-payment-password:${claimKey}`;

export function rememberPayment({ password, ...payment }: Payment) {
  try {
    if (password) sessionStorage.setItem(paymentPasswordKey(payment.claimKey), password);
    localStorage.setItem(paymentKey(payment.creator), JSON.stringify(payment));
  } catch {
    // Storage can be blocked. The page still keeps the payment while it stays open.
  }
}

/** Forgets this payment only. Another one that the same wallet made since then is kept. */
export function forgetPayment({ creator, claimKey }: Payment) {
  try {
    sessionStorage.removeItem(paymentPasswordKey(claimKey));
    if (recallPayment(creator)?.claimKey === claimKey) localStorage.removeItem(paymentKey(creator));
  } catch {
    // Nothing was stored.
  }
}

export function recallPayment(creator: Address | undefined): Payment | undefined {
  if (!creator) return undefined;
  try {
    const payment = JSON.parse(localStorage.getItem(paymentKey(creator)) ?? "null") as Payment | null;
    if (!payment) return undefined;
    return { ...payment, password: sessionStorage.getItem(paymentPasswordKey(payment.claimKey)) || undefined };
  } catch {
    return undefined;
  }
}
