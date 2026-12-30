import { scryptAsync } from "@noble/hashes/scrypt.js";
import { type Address, type Hex, bytesToHex, hexToBytes } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { contractAddress, chain } from "./config";

export const WORD_COUNT = 6;

/** Six random words, about 77 bits. The key's address is public, so weak passwords could be guessed offline. */
export async function generatePassword(): Promise<string> {
  const { words } = await import("./wordlist");
  const limit = Math.floor(2 ** 32 / words.length) * words.length;
  const picked: string[] = [];
  const buffer = new Uint32Array(1);
  while (picked.length < WORD_COUNT) {
    crypto.getRandomValues(buffer);
    if (buffer[0] < limit) picked.push(words[buffer[0] % words.length]); // reject the uneven tail
  }
  return picked.join("-");
}

/** Accepts spaces, dashes and capitals, since people type the password on phones. */
export function normalizePassword(input: string): string {
  return input
    .normalize("NFKC")
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter(Boolean)
    .join("-");
}

export const looksComplete = (input: string) => normalizePassword(input).split("-").length >= WORD_COUNT;

export function randomSalt(): Hex {
  return bytesToHex(crypto.getRandomValues(new Uint8Array(32)));
}

/** Slow on purpose: each guess costs an attacker the same work. Changing these values breaks existing buckets. */
export async function deriveClaimAccount(password: string, salt: Hex) {
  const key = await scryptAsync(new TextEncoder().encode(normalizePassword(password)), hexToBytes(salt), {
    N: 2 ** 15,
    r: 8,
    p: 1,
    dkLen: 32,
  });
  return privateKeyToAccount(bytesToHex(key));
}

export function claimTypedData(bucketId: bigint, recipient: Address) {
  return {
    domain: { name: "GiftBuckets", version: "1", chainId: chain.id, verifyingContract: contractAddress },
    types: {
      Claim: [
        { name: "bucketId", type: "uint256" },
        { name: "recipient", type: "address" },
      ],
    },
    primaryType: "Claim",
    message: { bucketId, recipient },
  } as const;
}
