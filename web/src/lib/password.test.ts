import { expect, test } from "vitest";
import { deriveClaimAccount, generatePassword, looksComplete, normalizePassword, randomSalt } from "./password";

const salt = `0x${"ab".repeat(32)}` as const;

test("generated passwords have six words and do not repeat", async () => {
  const made = await Promise.all(Array.from({ length: 200 }, generatePassword));
  expect(made.every(looksComplete)).toBe(true);
  expect(new Set(made).size).toBe(200);
  expect(made.every((p) => normalizePassword(p) === p)).toBe(true);
});

test("typing style does not change the key, but the words and salt do", async () => {
  const key = async (p: string, s: `0x${string}` = salt) => (await deriveClaimAccount(p, s)).address;
  const expected = await key("one-two-three-four-five-six");
  expect(await key("  One two  THREE four, five six ")).toBe(expected);
  expect(await key("one-two-three-four-five-seven")).not.toBe(expected);
  expect(await key("one-two-three-four-five-six", randomSalt())).not.toBe(expected);
});

test("key derivation is stable: a change here would lock existing buckets", async () => {
  expect((await deriveClaimAccount("one-two-three-four-five-six", salt)).address).toMatchInlineSnapshot(`"0xEA1F76F4dE923388EA55728A25cD70e18E68e016"`);
});

test("short passwords are caught early", () => {
  expect(looksComplete("one two three")).toBe(false);
});
