import { formatUnits, parseUnits } from "viem";
import type { Token } from "./config";

export function formatAmount(value: bigint, token: Token): string {
  const [whole, fraction] = formatUnits(value, token.decimals).split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${fraction ? `${grouped}.${fraction}` : grouped} ${token.symbol}`;
}

/** For balances: cut, never rounded up, to six decimals. */
export function formatBalance(value: bigint, token: Token): string {
  const unit = BigInt(10) ** BigInt(Math.max(token.decimals - 6, 0));
  return formatAmount((value / unit) * unit, token);
}

export function formatUsd(value: bigint, token: Token, price: number | undefined): string | undefined {
  if (price === undefined) return undefined;
  const usd = Number(formatUnits(value, token.decimals)) * price;
  if (usd > 0 && usd < 0.01) return "under $0.01";
  return `about ${usd.toLocaleString("en-US", { style: "currency", currency: "USD" })}`;
}

export const shortAddress = (address: string) => `${address.slice(0, 6)}…${address.slice(-4)}`;

/** Reads a typed amount. A comma works as the decimal point, but "1,000" could mean two things, so it is refused. */
export function parseAmount(text: string, decimals: number): bigint | undefined {
  const typed = text.trim();
  if (/^[1-9]\d{0,2},\d{3}$/.test(typed)) return undefined;
  const amount = typed.replace(",", ".");
  if (!new RegExp(`^(\\d+(\\.\\d{0,${decimals}})?|\\.\\d{1,${decimals}})$`).test(amount)) return undefined;
  return parseUnits(amount, decimals);
}
