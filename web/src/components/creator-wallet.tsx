"use client";

import { useState } from "react";
import { useDisconnect } from "wagmi";
import { isConfigured } from "@/lib/config";
import { readableError } from "@/lib/errors";
import { shortAddress } from "@/lib/format";
import { useWallet } from "@/lib/hooks";
import { Button, Notice, Skeleton } from "./ui";

/** Header control. Shows nothing until connected; pages carry the main Connect button. */
export function CreatorWallet() {
  const { address } = useWallet();
  const { mutate: disconnect } = useDisconnect();
  if (!address) return null;
  return (
    <details className="relative">
      <summary className="flex min-h-12 list-none items-center rounded-xl border border-line px-3 text-sm font-semibold tabular-nums hover:bg-sunken [&::-webkit-details-marker]:hidden">
        {shortAddress(address)}
      </summary>
      <div className="absolute right-0 z-10 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-xl border border-line bg-surface p-4 shadow-lg">
        <p className="text-sm break-all text-muted">{address}</p>
        <Button variant="secondary" className="mt-3 w-full" onClick={() => disconnect({})}>
          Disconnect wallet
        </Button>
      </div>
    </details>
  );
}

/** Wraps creator pages: they need a configured contract and a connected wallet. */
export function RequireWallet({ intro, children }: { intro: React.ReactNode; children: React.ReactNode }) {
  const wallet = useWallet();
  const [error, setError] = useState("");

  if (!isConfigured) return <Notice>The gift contract address has not been set for this site yet.</Notice>;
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
