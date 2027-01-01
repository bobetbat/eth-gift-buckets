"use client";

import { useEffect, useState } from "react";
import { UserRejectedRequestError } from "viem";
import { STORE } from "@/lib/device";
import { AppError } from "@/lib/errors";
import { useWallet } from "@/lib/hooks";
import { forgetMetaMaskLink, metaMaskMissed, useMetaMaskApp } from "@/lib/metamask";
import { useLang } from "./language";
import { Button, ButtonLink, ErrorNotice, Notice } from "./ui";

/**
 * The one way to connect, on every page. In a phone's browser it opens the MetaMask app, then people come back here.
 * If the app does not open, the same button becomes the way to get it.
 */
export function ConnectWallet({ className = "" }: { className?: string }) {
  const { t } = useLang();
  const { connect, isConnecting, usesApp, preload } = useWallet();
  const app = useMetaMaskApp();
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<unknown>();

  // Loaded ahead, because phones only open another app shortly after a tap.
  useEffect(() => {
    if (usesApp) preload();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per page
  }, [usesApp]);

  async function onConnect() {
    setError(undefined);
    setTried(true);
    forgetMetaMaskLink();
    try {
      await connect();
    } catch (e) {
      const declined = e instanceof UserRejectedRequestError;
      if (declined) forgetMetaMaskLink(); // whoever answers has the app
      else if (metaMaskMissed()) return; // no answer is expected while they install it
      setError(usesApp && !declined ? new AppError("noAnswer") : e);
    }
  }

  const missing = tried && app.step === "missing";
  const back = isConnecting && app.step === "back";

  // MetaMask's library waits another minute and refuses to start over. Nothing has been typed yet, so a reload is safe.
  const over = tried && isConnecting && app.step === "over";
  useEffect(() => {
    if (over) window.location.reload();
  }, [over]);

  return (
    <div className="grid gap-3">
      {missing || back ? (
        <ButtonLink href={app.link} className={className}>
          {missing ? t.connect.getApp : t.connect.openApp}
        </ButtonLink>
      ) : (
        <Button busy={isConnecting} onClick={onConnect} className={className}>
          {isConnecting ? (usesApp ? t.connect.waitingForApp : t.connect.waiting) : t.connect.button}
        </Button>
      )}
      {error !== undefined && <ErrorNotice error={error} />}
      {usesApp &&
        (isConnecting || missing ? (
          <div aria-live="polite">
            <Notice>{missing ? t.connect.didNotOpen : t.connect.approve}</Notice>
          </div>
        ) : (
          <p className="text-sm text-muted">
            {t.connect.newHere}{" "}
            <a href={STORE} className="font-semibold underline">
              {t.connect.install}
            </a>{" "}
            {t.connect.thenCreate}
          </p>
        ))}
    </div>
  );
}
