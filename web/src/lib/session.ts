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
