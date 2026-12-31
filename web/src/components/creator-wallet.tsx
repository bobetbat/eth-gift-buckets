"use client";

import { useState } from "react";
import { readableError } from "@/lib/errors";
import { useWallet } from "@/lib/hooks";
import { Button, Notice, Skeleton } from "./ui";

/** Wraps creator pages, which need a connected wallet. */
export function RequireWallet({ intro, children }: { intro: React.ReactNode; children: React.ReactNode }) {
  const wallet = useWallet();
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
        ) : (
          <Notice>
            No wallet found in this browser. Install{" "}
            <a className="font-semibold underline" href="https://metamask.io/download" target="_blank" rel="noreferrer">
              MetaMask
            </a>
            , or on a phone open this page inside the MetaMask app.
          </Notice>
        )}
        {error && <Notice tone="error">{error}</Notice>}
      </div>
    </section>
  );
}
