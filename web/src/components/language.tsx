"use client";

import { type ReactNode, createContext, useContext, useState } from "react";
import type { Token } from "@/lib/config";
import { formatAmount, formatBalance, formatUsd } from "@/lib/format";
import { LANG_COOKIE, type Lang, languages, messages } from "@/lib/i18n";

/** Texts and number formats for one language. */
const inLanguage = (lang: Lang) => ({
  lang,
  t: messages[lang],
  formatAmount: (value: bigint, token: Token) => formatAmount(value, token, lang),
  formatBalance: (value: bigint, token: Token) => formatBalance(value, token, lang),
  formatUsd: (value: bigint, token: Token, price: number | undefined) => formatUsd(value, token, price, lang),
});
const all = { en: inLanguage("en"), ru: inLanguage("ru") };

type LangValue = (typeof all)[Lang] & { setLang: (lang: Lang) => void };
const LangContext = createContext<LangValue>({ ...all.en, setLang: () => {} });
export const useLang = () => useContext(LangContext);

export function LanguageProvider({ initial, children }: { initial: Lang; children: ReactNode }) {
  const [lang, setState] = useState(initial);
  /** Changes the text in place. A reload would lose a typed password or a bucket that is about to be paid. */
  function setLang(next: Lang) {
    const year = 60 * 60 * 24 * 365;
    document.cookie = `${LANG_COOKIE}=${next}; path=/; max-age=${year}; samesite=lax`;
    document.documentElement.lang = next;
    for (const page of ["create", "manage", "gift"] as const)
      document.title = document.title.replace(messages[lang].titles[page], messages[next].titles[page]);
    setState(next);
  }
  return <LangContext value={{ ...all[lang], setLang }}>{children}</LangContext>;
}

/** Shows short codes, or full names where there is room. */
export function LanguageSwitch({ full }: { full?: boolean }) {
  const { lang, setLang, t } = useLang();
  return (
    <div role="group" aria-label={t.language} className="flex gap-1 rounded-xl bg-sunken p-1">
      {languages.map(({ code, name }) => (
        <button
          key={code}
          type="button"
          lang={code}
          aria-pressed={lang === code}
          onClick={() => setLang(code)}
          className="min-h-11 min-w-11 flex-1 rounded-lg px-2 text-sm font-semibold text-muted aria-pressed:bg-surface aria-pressed:text-ink aria-pressed:shadow-sm"
        >
          {full ? (
            name
          ) : (
            <>
              {code.toUpperCase()}
              <span className="sr-only"> {name}</span>
            </>
          )}
        </button>
      ))}
    </div>
  );
}
