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
const paymentKey = `gift-payment:${contractAddress}`;

/** Every tab has to know about the payment. The password still stays in this one. */
export function rememberPayment(payment: Payment | undefined) {
  try {
    if (payment) {
      const { password = "", ...rest } = payment;
      sessionStorage.setItem(paymentKey, password);
      localStorage.setItem(paymentKey, JSON.stringify(rest));
    } else {
      sessionStorage.removeItem(paymentKey);
      localStorage.removeItem(paymentKey);
    }
  } catch {
    // Storage can be blocked. The page still keeps the payment while it stays open.
  }
}

export function recallPayment(creator: Address | undefined): Payment | undefined {
  try {
    const payment = JSON.parse(localStorage.getItem(paymentKey) ?? "null") as Payment | null;
    if (!payment || payment.creator !== creator) return undefined;
    return { ...payment, password: sessionStorage.getItem(paymentKey) || undefined };
  } catch {
    return undefined;
  }
}
