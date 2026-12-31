"use client";

import { useEffect, useState } from "react";
import { UserRejectedRequestError } from "viem";
import { readableError } from "@/lib/errors";
import { useWallet } from "@/lib/hooks";
import { forgetMetaMaskLink, useMetaMaskLink } from "@/lib/metamask";
import { Button, Notice } from "./ui";

/** The one way to connect, on every page. In a phone's browser it opens the MetaMask app, then people come back here. */
export function ConnectWallet({ className = "" }: { className?: string }) {
  const { connect, isConnecting, usesApp, preload } = useWallet();
  const appLink = useMetaMaskLink();
  const [error, setError] = useState("");

  // Loaded ahead, because phones only open another app shortly after a tap.
  useEffect(() => {
    if (usesApp) preload();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per page
  }, [usesApp]);

  async function onConnect() {
    setError("");
    forgetMetaMaskLink();
    try {
      await connect();
    } catch (e) {
      const declined = e instanceof UserRejectedRequestError;
      setError(usesApp && !declined ? "MetaMask did not answer. Tap Connect wallet to try again." : readableError(e));
    }
  }

  return (
    <div className="grid gap-3">
      <Button busy={isConnecting} onClick={onConnect} className={className}>
        {isConnecting ? (usesApp ? "Waiting for MetaMask" : "Check your wallet…") : "Connect wallet"}
      </Button>
      {error && <Notice tone="error">{error}</Notice>}
      {usesApp &&
        (isConnecting && appLink ? (
          <div aria-live="polite">
            <Notice>
              Approve the connection in MetaMask, then come back to this page. MetaMask did not open?{" "}
              <a href={appLink} className="font-semibold underline">
                Open or install it
              </a>
              .
            </Notice>
          </div>
        ) : (
          <p className="text-sm text-muted">
            New to MetaMask?{" "}
            <a href="https://metamask.app.link/" className="font-semibold underline">
              Install the free app
            </a>{" "}
            and create a wallet first. Write down the recovery phrase it gives you, and never share it.
          </p>
        ))}
    </div>
  );
}
