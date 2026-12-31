import { expect, test } from "vitest";
import { tokenOf, ETH } from "../config";
import { formatAmount, formatUsd } from "../format";
import { messages, pickLang } from ".";

test("the saved choice wins, then the browser's order, then English", () => {
  expect(pickLang("ru", "en-US,en;q=0.9")).toBe("ru");
  expect(pickLang("en", "ru-RU")).toBe("en");
  expect(pickLang(undefined, "ru-RU,ru;q=0.9,en;q=0.8")).toBe("ru");
  expect(pickLang(undefined, "en-GB,en;q=0.9,ru;q=0.8")).toBe("en");
  expect(pickLang(undefined, "kk-KZ,kk;q=0.9,ru;q=0.8,en;q=0.7")).toBe("ru");
  expect(pickLang(undefined, "en;q=0.5, ru")).toBe("ru");
  expect(pickLang(undefined, "ru;q=0, de")).toBe("en");
  for (const header of [null, "", "*", "de-DE,fr;q=0.5", ";;,=;q=x"]) expect(pickLang("xx", header)).toBe("en");
});

/** Every text as a sentence, with sample values where one takes them. */
function sentences(node: unknown, path = ""): [string, string][] {
  if (typeof node === "string") return [[path, node]];
  if (typeof node === "function") return [[path, String(node("7", "9"))]];
  return Object.entries(node as object).flatMap(([key, value]) => sentences(value, `${path}.${key}`));
}

test("every text is translated and keeps the values it is given", () => {
  const russian = new Map(sentences(messages.ru));
  const english = sentences(messages.en);
  expect([...russian.keys()].sort()).toEqual(english.map(([path]) => path).sort());
  for (const [path, text] of english) {
    if (path === ".locale") continue;
    const translated = russian.get(path)!;
    expect(translated, path).toMatch(/[а-яё]/i);
    expect(translated.match(/MetaMask|Etherscan|\b[79]\b/g)?.sort(), path).toEqual(
      text.match(/MetaMask|Etherscan|\b[79]\b/g)?.sort(),
    );
  }
});

test("Russian counts and amounts read correctly", () => {
  const { gifts } = messages.ru.create;
  expect([1, 2, 5, 11, 21, 104, 1000].map((n) => gifts(n).split(",")[0])).toEqual([
    "1 подарок",
    "2 подарка",
    "5 подарков",
    "11 подарков",
    "21 подарок",
    "104 подарка",
    "1000 подарков",
  ]);
  const usdc = { ...ETH, symbol: "USDC", decimals: 6 };
  expect(formatAmount(1_234_567_500_000n, usdc, "ru")).toBe("1\u00a0234\u00a0567,5 USDC");
  expect(formatAmount(1_234_567_500_000n, usdc, "en")).toBe("1,234,567.5 USDC");
  expect(formatUsd(10n ** 16n, ETH, 1640, "ru")).toMatch(/^около 16,40\s\$$/);
  expect(formatUsd(10n ** 16n, ETH, 1640, "en")).toBe("about $16.40");
  expect(formatUsd(1n, ETH, 1640, "en")).toBe("under $0.01");
  expect(formatAmount(5n, tokenOf("0x1111111111111111111111111111111111111111"), "ru")).toContain("единиц 0x1111");
});
