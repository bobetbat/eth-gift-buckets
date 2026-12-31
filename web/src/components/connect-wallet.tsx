"use client";

import { useEffect, useState } from "react";
import { UserRejectedRequestError } from "viem";
import { AppError } from "@/lib/errors";
import { useWallet } from "@/lib/hooks";
import { forgetMetaMaskLink, useMetaMaskLink } from "@/lib/metamask";
import { useLang } from "./language";
import { Button, ErrorNotice, Notice } from "./ui";

/** The one way to connect, on every page. In a phone's browser it opens the MetaMask app, then people come back here. */
export function ConnectWallet({ className = "" }: { className?: string }) {
  const { t } = useLang();
  const { connect, isConnecting, usesApp, preload } = useWallet();
  const appLink = useMetaMaskLink();
  const [error, setError] = useState<unknown>();

  // Loaded ahead, because phones only open another app shortly after a tap.
  useEffect(() => {
    if (usesApp) preload();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per page
  }, [usesApp]);

  async function onConnect() {
    setError(undefined);
    forgetMetaMaskLink();
    try {
      await connect();
    } catch (e) {
      const declined = e instanceof UserRejectedRequestError;
      setError(usesApp && !declined ? new AppError("noAnswer") : e);
    }
  }

  return (
    <div className="grid gap-3">
      <Button busy={isConnecting} onClick={onConnect} className={className}>
        {isConnecting ? (usesApp ? t.connect.waitingForApp : t.connect.waiting) : t.connect.button}
      </Button>
      {error !== undefined && <ErrorNotice error={error} />}
      {usesApp &&
        (isConnecting && appLink ? (
          <div aria-live="polite">
            <Notice>
              {t.connect.approve}{" "}
              <a href={appLink} className="font-semibold underline">
                {t.connect.openOrInstall}
              </a>
              .
            </Notice>
          </div>
        ) : (
          <p className="text-sm text-muted">
            {t.connect.newHere}{" "}
            <a href="https://metamask.app.link/" className="font-semibold underline">
              {t.connect.install}
            </a>{" "}
            {t.connect.thenCreate}
          </p>
        ))}
    </div>
  );
}
