"use client";

import { useWallet } from "@/lib/hooks";
import { ConnectWallet } from "./connect-wallet";
import { Notice, Skeleton } from "./ui";

/** Wraps creator pages, which need a connected wallet. */
export function RequireWallet({ intro, children }: { intro: React.ReactNode; children: React.ReactNode }) {
  const wallet = useWallet();

  if (!wallet.ready) return <Skeleton className="h-48" />;
  if (wallet.address) return children;
  return (
    <section className="max-w-xl">
      {intro}
      <div className="mt-6 grid gap-3 sm:justify-start">
        {wallet.hasWallet ? (
          <ConnectWallet />
        ) : (
          <Notice>
            No wallet found in this browser. Install{" "}
            <a className="font-semibold underline" href="https://metamask.io/download" target="_blank" rel="noreferrer">
              MetaMask
            </a>
            , then reload this page.
          </Notice>
        )}
      </div>
    </section>
  );
}
