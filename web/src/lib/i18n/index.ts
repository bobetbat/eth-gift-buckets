import { en } from "./en";
import { ru } from "./ru";

export type Messages = typeof en;
export type Lang = "en" | "ru";
export type ErrorKey = keyof Messages["errors"];

export const messages: Record<Lang, Messages> = { en, ru };
/** Each language is named in itself, so people can find theirs from any page. */
export const languages: { code: Lang; name: string }[] = [
  { code: "en", name: "English" },
  { code: "ru", name: "Русский" },
];
export const LANG_COOKIE = "lang";

const isLang = (value: string | undefined): value is Lang => value === "en" || value === "ru";

/** The language picked on the site, else the first one we have from the browser's own list, else English. */
export function pickLang(saved: string | undefined, acceptLanguage: string | null): Lang {
  if (isLang(saved)) return saved;
  const wanted = (acceptLanguage ?? "")
    .split(",")
    .map((entry) => {
      const [tag, ...options] = entry.trim().toLowerCase().split(";");
      const weight = options.find((o) => o.trim().startsWith("q="));
      return { lang: tag.split("-")[0], weight: weight ? Number(weight.split("=")[1]) : 1 };
    })
    .filter(({ weight }) => weight > 0)
    .sort((a, b) => b.weight - a.weight)
    .map(({ lang }) => lang);
  return wanted.find(isLang) ?? "en";
}
