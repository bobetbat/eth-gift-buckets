import { expect, test } from "vitest";
import { tokenOf } from "./config";
import { formatAmount, parseAmount } from "./format";

test("amounts accept a dot or comma as the decimal point and refuse anything unclear", () => {
  expect(parseAmount("0.01", 18)).toBe(10n ** 16n);
  expect(parseAmount("0,01", 18)).toBe(10n ** 16n);
  expect(parseAmount("0,001", 18)).toBe(10n ** 15n);
  expect(parseAmount("1,5", 6)).toBe(1_500_000n);
  expect(parseAmount("1000", 6)).toBe(1_000_000_000n);
  for (const text of ["1,000", "10,000", "1,000,000", "1,000.50", "1.0000001", "-1", "1e3", "", "abc"])
    expect(parseAmount(text, 6), text).toBeUndefined();
});

test("a token missing from the settings is never shown as ETH", () => {
  const other = "0x1111111111111111111111111111111111111111";
  expect(formatAmount(20_000_000n, tokenOf(other), "en")).toBe(`20,000,000 units of ${other}`);
});
