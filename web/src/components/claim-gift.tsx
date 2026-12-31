"use client";

import { type FormEvent, type ReactNode, useId, useState } from "react";
import { type Address, type Hash, type Hex, parseEventLogs } from "viem";
import { useConfig, useDisconnect, useReadContract } from "wagmi";
import { getConnection, readContract, switchChain, writeContract } from "wagmi/actions";
import { giftBucketsAbi } from "@/lib/abi";
import { ETH, chain, explorerTx, tokenOf } from "@/lib/config";
import { AppError } from "@/lib/errors";
import { claimFromReserve } from "@/lib/fees";
import { shortAddress } from "@/lib/format";
import { contract, parseBucketId, useBucket, usePrices, useWallet } from "@/lib/hooks";
import { claimTypedData, deriveClaimAccount, looksComplete } from "@/lib/password";
import { confirmed } from "@/lib/tx";
import { ConnectWallet } from "./connect-wallet";
import { LanguageSwitch, useLang } from "./language";
import { Button, ButtonLink, ErrorNotice, Notice, Skeleton, Wordmark } from "./ui";

type Step = "password" | "sending" | "arrived" | "switch" | "confirm";
type Signed = { recipient: Address; signature: Hex; reason: "empty" | "slow" };

export function ClaimGift({ id: idText }: { id: string }) {
  const { t, formatAmount, formatUsd } = useLang();
  const id = parseBucketId(idText);
  const inputId = useId();
  const config = useConfig();
  const wallet = useWallet();
  const { mutate: disconnect } = useDisconnect();
  const prices = usePrices();
  const { data: bucket, missing, failed, refetch } = useBucket(id);
  const claimedBefore = useReadContract({
    ...contract,
    functionName: "hasClaimed",
    args: id !== undefined && wallet.address ? [id, wallet.address] : undefined,
    query: { enabled: id !== undefined && Boolean(wallet.address) },
  });

  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const [progress, setProgress] = useState<Step>();
  const [error, setError] = useState<unknown>();
  const [signed, setSigned] = useState<Signed>(); // set when the person may pay the fee themselves
  const [done, setDone] = useState<{ hash?: Hash; recipient: Address }>();

  if (id === undefined)
    return <Message title={t.gift.brokenLink}>{t.gift.brokenLinkText}</Message>;
  if (missing) return <Message title={t.gift.missing}>{t.gift.brokenLinkText}</Message>;
  if (failed)
    return (
      <Message title={t.gift.failed}>
        {t.gift.failedText}
        <Button variant="secondary" className="mt-5 w-full" onClick={() => refetch()}>
          {t.gift.tryAgain}
        </Button>
      </Message>
    );
  if (!bucket || !wallet.ready) return <Skeleton className="h-96" />;

  const bucketId = id;
  const token = tokenOf(bucket.token);
  const amount = formatAmount(bucket.amountPerGift, token);
  const usd = formatUsd(bucket.amountPerGift, token, prices?.[token.symbol]);

  if (done || claimedBefore.data) {
    const recipient = done?.recipient ?? wallet.address!;
    const url = done?.hash && explorerTx(done.hash);
    return (
      <div aria-live="polite">
        <Top />
        <section className="rounded-t-3xl bg-brand px-6 pt-8 pb-7 text-center text-on-brand">
          <h1 className="text-3xl font-bold break-words">
            {done ? t.gift.yours(amount) : t.gift.already}
          </h1>
          <p className="mt-2">{t.gift.sentTo(shortAddress(recipient))}</p>
        </section>
        <div aria-hidden className="h-2.5 bg-ribbon" />
        <section className="grid gap-4 rounded-b-3xl bg-surface px-5 py-6 sm:px-6">
          <p>
            {t.gift.seeIt}
            {token !== ETH && ` ${t.gift.seeToken(token.symbol)}`}
          </p>
          <Notice>
            <strong>{t.gift.keepSafe}</strong> {t.gift.keepSafeText}
          </Notice>
          {url && (
            <a href={url} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center underline">
              {t.gift.seeTransfer}
            </a>
          )}
          {!done && (
            <Button variant="secondary" onClick={() => disconnect({})}>
              {t.gift.otherWallet}
            </Button>
          )}
        </section>
      </div>
    );
  }
  if (bucket.closed) return <Message title={t.gift.closed}>{t.gift.closedText}</Message>;
  if (bucket.claimedCount === bucket.giftCount)
    return <Message title={t.gift.gone}>{t.gift.goneText}</Message>;

  async function finish(hash: Hash, recipient: Address) {
    setProgress("sending");
    const { logs, transactionHash } = await confirmed(config, hash);
    const paid = parseEventLogs({ abi: giftBucketsAbi, eventName: "GiftClaimed", logs, args: { bucketId, recipient } });
    if (!paid.length) throw new AppError("giftNotSent");
    setDone({ hash: transactionHash, recipient });
  }

  async function claim(event: FormEvent) {
    event.preventDefault();
    setError(undefined);
    setSigned(undefined);
    if (!looksComplete(password)) {
      setError(new AppError("sixWords"));
      return;
    }
    try {
      setProgress("password");
      const recipient = await wallet.connect();
      if (await readContract(config, { ...contract, functionName: "hasClaimed", args: [bucketId, recipient] }))
        throw new AppError("AlreadyClaimed");

      const account = await deriveClaimAccount(password, bucket!.salt);
      if (account.address !== bucket!.claimKey) throw new AppError("WrongPassword");
      const signature = await account.signTypedData(claimTypedData(bucketId, recipient));

      setProgress("sending");
      const result = await claimFromReserve(config, account, [bucketId, recipient, signature]);
      if (result.paid) return setDone({ hash: result.hash, recipient });
      setSigned({ recipient, signature, reason: result.reason });
    } catch (e) {
      setError(e);
      void refetch();
      void claimedBefore.refetch();
    } finally {
      setProgress(undefined);
    }
  }

  async function payOwnFee({ recipient, signature }: Signed) {
    setError(undefined);
    try {
      // The earlier claim may have arrived while this person was deciding. Then there is no fee to pay.
      setProgress("arrived");
      if (await readContract(config, { ...contract, functionName: "hasClaimed", args: [bucketId, recipient] }))
        return setDone({ recipient });
      if (getConnection(config).chainId !== chain.id) {
        setProgress("switch");
        await switchChain(config, { chainId: chain.id });
      }
      setProgress("confirm");
      const args = [bucketId, recipient, signature] as const;
      await finish(await writeContract(config, { ...contract, functionName: "claim", args }), recipient);
    } catch (e) {
      setError(e);
      void refetch();
      void claimedBefore.refetch();
    } finally {
      setProgress(undefined);
    }
  }

  const steps: Record<Step, string> = {
    password: t.checkingPassword,
    sending: t.gift.sending,
    arrived: t.gift.checkingArrival,
    switch: t.switchTo(chain.name),
    confirm: t.gift.confirm,
  };

  return (
    <div>
      <Top />
      <section className="rounded-t-3xl bg-brand px-6 pt-8 pb-7 text-center text-on-brand">
        <h1 className="text-lg font-semibold">{t.gift.title}</h1>
        <p className="mt-1 text-4xl font-bold break-words">{amount}</p>
        {usd && <p className="mt-1">{usd}</p>}
      </section>
      <div aria-hidden className="h-2.5 bg-ribbon" />
      <section className="rounded-b-3xl bg-surface px-5 py-6 sm:px-6">
        {!wallet.hasWallet ? (
          <GetWallet />
        ) : !wallet.address ? (
          <>
            <h2 className="text-xl font-bold">{t.gift.connect}</h2>
            <p className="mt-1 mb-5 text-muted">{t.gift.connectText}</p>
            <ConnectWallet className="min-h-14 w-full" />
          </>
        ) : (
          <form onSubmit={claim} noValidate>
            <div className="mb-4 flex items-center justify-between gap-3 rounded-xl bg-sunken pl-4 text-sm">
              <span>
                {t.gift.connected} <span className="font-semibold tabular-nums">{shortAddress(wallet.address)}</span>
              </span>
              <button
                type="button"
                disabled={Boolean(progress)}
                onClick={() => disconnect({})}
                className="min-h-12 rounded-xl px-4 font-semibold text-brand disabled:opacity-50"
              >
                {t.gift.disconnect}
              </button>
            </div>
            <label htmlFor={inputId} className="font-semibold">
              {t.giftPassword}
            </label>
            <div className="relative mt-1.5">
              <input
                id={inputId}
                type={visible ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoCapitalize="none"
                autoCorrect="off"
                autoComplete="off"
                spellCheck={false}
                enterKeyHint="go"
                disabled={Boolean(progress)}
                aria-describedby={`${inputId}help`}
                className="min-h-13 w-full rounded-xl border border-field-line bg-surface pr-26 pl-4 text-lg"
              />
              <button
                type="button"
                onClick={() => setVisible(!visible)}
                className="absolute inset-y-0 right-1 min-w-14 rounded-lg px-2 font-semibold text-brand"
                aria-label={visible ? t.gift.hidePassword : t.gift.showPassword}
              >
                {visible ? t.gift.hide : t.gift.show}
              </button>
            </div>
            <p id={`${inputId}help`} className="mt-1.5 text-sm text-muted">
              {t.gift.passwordHelp}
            </p>
            <Button type="submit" busy={Boolean(progress)} disabled={!password.trim()} className="mt-4 min-h-14 w-full">
              <span aria-live="polite">{progress ? steps[progress] : t.gift.claim}</span>
            </Button>
            {progress === "sending" && (
              <p className="mt-2 text-center text-sm text-muted">
                {t.gift.sendingText}
              </p>
            )}
            {error !== undefined && (
              <div className="mt-3">
                <ErrorNotice error={error} />
              </div>
            )}
            {signed && !progress && (
              <div className="mt-3 grid gap-3">
                <Notice>
                  {signed.reason === "empty" ? t.gift.feesEmpty : t.gift.feesSlow}
                </Notice>
                <Button variant="secondary" onClick={() => payOwnFee(signed)}>
                  {t.gift.payFee}
                </Button>
              </div>
            )}
          </form>
        )}
      </section>
      <p className="mx-auto mt-5 max-w-sm text-center text-sm text-muted">
        {t.gift.neverType}
      </p>
    </div>
  );
}

/** Recipients have no menu, so the language switch is always in view. */
function Top() {
  return (
    <div className="mb-5 flex items-center justify-between gap-3">
      <Wordmark />
      <LanguageSwitch />
    </div>
  );
}

function GetWallet() {
  const { t } = useLang();
  const step = "flex size-8 shrink-0 items-center justify-center rounded-full bg-sunken font-bold";
  return (
    <>
      <h2 className="text-xl font-bold">{t.gift.getWallet}</h2>
      <p className="mt-1 text-muted">{t.gift.getWalletText}</p>
      <ol className="mt-5 grid gap-6">
        <li className="flex gap-3">
          <span className={step}>1</span>
          <div className="flex-1">
            <p className="font-semibold">{t.gift.install}</p>
            <p className="text-sm text-muted">{t.gift.installText}</p>
            <ButtonLink href="https://metamask.io/download" target="_blank" rel="noreferrer" className="mt-3 w-full">
              {t.connect.getApp}
            </ButtonLink>
          </div>
        </li>
        <li className="flex gap-3">
          <span className={step}>2</span>
          <div className="flex-1">
            <p className="font-semibold">{t.gift.comeBack}</p>
            <p className="text-sm text-muted">{t.gift.comeBackText}</p>
            <Button variant="secondary" className="mt-3 w-full" onClick={() => window.location.reload()}>
              {t.gift.reload}
            </Button>
          </div>
        </li>
      </ol>
    </>
  );
}

function Message({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="text-center" aria-live="polite">
      <Top />
      <h1 className="text-3xl font-bold">{title}</h1>
      <div className="mt-3 text-lg text-muted">{children}</div>
    </section>
  );
}
