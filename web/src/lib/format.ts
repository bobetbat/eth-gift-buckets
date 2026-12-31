import { formatUnits, parseUnits } from "viem";
import type { Token } from "./config";
import { type Lang, messages } from "./i18n";

const numbers = {
  en: { locale: "en-US", point: ".", group: "," },
  ru: { locale: "ru-RU", point: ",", group: "\u00a0" },
};

export function formatAmount(value: bigint, token: Token, lang: Lang): string {
  const { point, group } = numbers[lang];
  const [whole, fraction] = formatUnits(value, token.decimals).split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, group);
  const unit = token.unknown ? messages[lang].unitsOf(token.address) : token.symbol;
  return `${fraction ? `${grouped}${point}${fraction}` : grouped} ${unit}`;
}

/** For balances: cut, never rounded up, to six decimals. */
export function formatBalance(value: bigint, token: Token, lang: Lang): string {
  const unit = BigInt(10) ** BigInt(Math.max(token.decimals - 6, 0));
  return formatAmount((value / unit) * unit, token, lang);
}

export function formatUsd(value: bigint, token: Token, price: number | undefined, lang: Lang): string | undefined {
  if (price === undefined) return undefined;
  const dollars = (usd: number) =>
    usd.toLocaleString(numbers[lang].locale, { style: "currency", currency: "USD" });
  const usd = Number(formatUnits(value, token.decimals)) * price;
  return usd > 0 && usd < 0.01 ? messages[lang].under(dollars(0.01)) : messages[lang].about(dollars(usd));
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
