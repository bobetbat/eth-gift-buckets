"use client";

import { useState } from "react";
import { readableError } from "@/lib/errors";
import { useMetaMaskLink, useWallet } from "@/lib/hooks";
import { Button, ButtonLink, Notice, Skeleton } from "./ui";

/** Wraps creator pages, which need a connected wallet. */
export function RequireWallet({ intro, children }: { intro: React.ReactNode; children: React.ReactNode }) {
  const wallet = useWallet();
  const metaMaskLink = useMetaMaskLink();
  const [error, setError] = useState("");

  if (!wallet.ready) return <Skeleton className="h-48" />;
  if (wallet.address) return children;
  return (
    <section className="max-w-xl">
      {intro}
      <div className="mt-6 grid gap-3 sm:justify-start">
        {wallet.hasWallet ? (
          <Button
            busy={wallet.isConnecting}
            onClick={async () => {
              setError("");
              await wallet.connect().catch((e) => setError(readableError(e)));
            }}
          >
            {wallet.isConnecting ? "Check your wallet…" : "Connect wallet"}
          </Button>
        ) : metaMaskLink ? (
          <>
            <ButtonLink href={metaMaskLink}>Open in MetaMask</ButtonLink>
            <p className="text-muted">
              On a phone, your wallet only works with this site inside the MetaMask app. If you do not have the app yet,{" "}
              <a className="font-semibold underline" href="https://metamask.io/download" target="_blank" rel="noreferrer">
                get MetaMask
              </a>{" "}
              first.
            </p>
          </>
        ) : (
          <Notice>
            No wallet found in this browser. Install{" "}
            <a className="font-semibold underline" href="https://metamask.io/download" target="_blank" rel="noreferrer">
              MetaMask
            </a>
            , then reload this page.
          </Notice>
        )}
        {error && <Notice tone="error">{error}</Notice>}
      </div>
    </section>
  );
}
