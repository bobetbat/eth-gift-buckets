"use client";

import Link from "next/link";
import { useDisconnect } from "wagmi";
import { networks, onTestnet, pathTo } from "@/lib/config";
import { shortAddress } from "@/lib/format";
import { useMounted, useWallet } from "@/lib/hooks";
import { Button, Wordmark } from "./ui";

export function Header() {
  const mounted = useMounted();
  return (
    <header className="border-b border-line bg-surface">
      <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-2">
        <Link
          href={mounted ? pathTo("/") : "/"}
          className="flex min-h-12 items-center rounded-lg"
          aria-label="Gift Buckets, my buckets"
        >
          <Wordmark />
        </Link>
        {mounted && <Menu />}
      </div>
    </header>
  );
}

/** Corner menu: which network this page uses, and the connected wallet. */
function Menu() {
  const { address } = useWallet();
  const { mutate: disconnect } = useDisconnect();
  return (
    <details
      className="relative"
      onKeyDown={(e) => e.key === "Escape" && e.currentTarget.removeAttribute("open")}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && e.currentTarget.removeAttribute("open")}
    >
      <summary
        aria-label="Menu"
        className="flex min-h-12 min-w-12 list-none items-center justify-center gap-2.5 rounded-xl border border-line px-3 text-sm font-semibold tabular-nums hover:bg-sunken [&::-webkit-details-marker]:hidden"
      >
        {address && <span className="max-[22rem]:hidden">{shortAddress(address)}</span>}
        <svg viewBox="0 0 20 20" aria-hidden className="size-5 stroke-current stroke-2">
          <path d="M3 5.500h14M3 10h14M3 14.500h14" strokeLinecap="round" />
        </svg>
      </summary>
      <div
        tabIndex={-1}
        className="absolute right-0 z-10 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-xl border border-line bg-surface p-2 shadow-lg"
      >
        <p className="px-3 pt-2 pb-1 text-sm text-muted">Network</p>
        <ul>
          {networks.map(({ name, note, home, current }) => (
            <li key={home}>
              {/* A plain link on purpose: the network is chosen while the page loads. */}
              <a
                href={home}
                aria-current={current || undefined}
                className="flex min-h-14 items-center justify-between gap-3 rounded-lg px-3 py-2 hover:bg-sunken aria-current:bg-sunken"
              >
                <span>
                  <span className="block font-semibold">{name}</span>
                  <span className="block text-sm text-muted">{note}</span>
                </span>
                {current && (
                  <svg viewBox="0 0 20 20" aria-hidden className="size-5 fill-none stroke-brand stroke-2">
                    <path d="m4 10.500 4 4 8-9" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                )}
              </a>
            </li>
          ))}
        </ul>
        {address && (
          <div className="mt-2 border-t border-line px-3 pt-3 pb-2">
            <p className="text-sm text-muted">Wallet</p>
            <p className="mt-1 text-sm break-all">{address}</p>
            <Button variant="secondary" className="mt-3 w-full" onClick={() => disconnect({})}>
              Disconnect wallet
            </Button>
          </div>
        )}
      </div>
    </details>
  );
}

/** Shown on every testnet page, gifts included, so nobody mistakes a practice gift for a real one. */
export function TestnetNotice() {
  if (!useMounted() || !onTestnet) return null;
  return (
    <p className="bg-note-soft px-4 py-2 text-center text-sm font-semibold">
      Test network. Nothing here has real value.
    </p>
  );
}
