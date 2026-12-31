"use client";

import type { ReactNode } from "react";
import { useWallet } from "@/lib/hooks";
import { ConnectWallet } from "./connect-wallet";
import { useLang } from "./language";
import { Notice, Skeleton } from "./ui";

/** Wraps creator pages, which need a connected wallet. */
export function RequireWallet({ page, children }: { page: "home" | "create" | "manage"; children: ReactNode }) {
  const { t } = useLang();
  const wallet = useWallet();

  if (!wallet.ready) return <Skeleton className="h-48" />;
  if (wallet.address) return children;
  return (
    <section className="max-w-xl">
      <h1 className={`font-bold ${page === "home" ? "text-3xl" : "text-2xl"}`}>{t.intro[page]}</h1>
      {page === "home" && <p className="mt-3 text-lg text-muted">{t.intro.homeText}</p>}
      <div className="mt-6 grid gap-3 sm:justify-start">
        {wallet.hasWallet ? (
          <ConnectWallet />
        ) : (
          <Notice>
            {t.connect.noWallet}{" "}
            <a className="font-semibold underline" href="https://metamask.io/download" target="_blank" rel="noreferrer">
              MetaMask
            </a>
            {t.connect.thenReload}
          </Notice>
        )}
      </div>
    </section>
  );
}
