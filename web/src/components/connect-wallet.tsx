"use client";

import { useState } from "react";
import { useWallet } from "@/lib/hooks";
import { useMetaMaskApp } from "@/lib/metamask";
import { useLang } from "./language";
import { Button, ButtonLink, ErrorNotice, Notice } from "./ui";

/**
 * The one way to connect, on every page. In a phone's browser it is a link that opens the MetaMask app, or the store
 * when the app is missing. People come back here afterwards.
 */
export function ConnectWallet({ className = "" }: { className?: string }) {
  const { askApp } = useWallet();
  return askApp ? <ConnectApp ask={askApp} className={className} /> : <ConnectInBrowser className={className} />;
}

function ConnectApp({ ask, className }: { ask: () => Promise<void>; className: string }) {
  const { t } = useLang();
  const { link, busy, tried, error, onTap } = useMetaMaskApp(ask);
  return (
    <div className="grid gap-3">
      {busy ? (
        <Button busy className={className}>
          {t.connect.waitingForApp}
        </Button>
      ) : (
        <ButtonLink href={link} onClick={onTap} className={className}>
          {t.connect.button}
        </ButtonLink>
      )}
      {error !== undefined ? (
        <ErrorNotice error={error} />
      ) : tried ? (
        <div aria-live="polite">
          <Notice>{t.connect.approve}</Notice>
        </div>
      ) : (
        <p className="text-sm text-muted">{t.connect.newHere}</p>
      )}
    </div>
  );
}

function ConnectInBrowser({ className }: { className: string }) {
  const { t } = useLang();
  const { connect, isConnecting } = useWallet();
  const [error, setError] = useState<unknown>();
  return (
    <div className="grid gap-3">
      <Button
        busy={isConnecting}
        onClick={() => {
          setError(undefined);
          connect().catch(setError);
        }}
        className={className}
      >
        {isConnecting ? t.connect.waiting : t.connect.button}
      </Button>
      {error !== undefined && <ErrorNotice error={error} />}
    </div>
  );
}
