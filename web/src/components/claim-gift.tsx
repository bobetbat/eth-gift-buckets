"use client";

import { type FormEvent, type ReactNode, useId, useState } from "react";
import { type Address, type Hash, type Hex, parseEventLogs } from "viem";
import { useConfig, useDisconnect, useReadContract } from "wagmi";
import { getConnection, readContract, switchChain, writeContract } from "wagmi/actions";
import { giftBucketsAbi } from "@/lib/abi";
import { ETH, chain, explorerTx, tokenOf } from "@/lib/config";
import { AppError, messageFor, readableError } from "@/lib/errors";
import { claimFromReserve } from "@/lib/fees";
import { formatAmount, formatUsd, shortAddress } from "@/lib/format";
import { contract, parseBucketId, useBucket, usePrices, useWallet } from "@/lib/hooks";
import { claimTypedData, deriveClaimAccount, looksComplete } from "@/lib/password";
import { confirmed } from "@/lib/tx";
import { ConnectWallet } from "./connect-wallet";
import { Button, ButtonLink, Notice, Skeleton, Wordmark } from "./ui";

const SENDING = "Sending your gift";

type Signed = { recipient: Address; signature: Hex; reason: "empty" | "slow" };

export function ClaimGift({ id: idText }: { id: string }) {
  const id = parseBucketId(idText);
  const inputId = useId();
  const config = useConfig();
  const wallet = useWallet();
  const { mutate: disconnect } = useDisconnect();
  const prices = usePrices();
  const { data: bucket, isError, refetch } = useBucket(id);
  const claimedBefore = useReadContract({
    ...contract,
    functionName: "hasClaimed",
    args: id !== undefined && wallet.address ? [id, wallet.address] : undefined,
    query: { enabled: id !== undefined && Boolean(wallet.address) },
  });

  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const [signed, setSigned] = useState<Signed>(); // set when the person may pay the fee themselves
  const [done, setDone] = useState<{ hash?: Hash; recipient: Address }>();

  if (id === undefined)
    return <Message title="This gift link does not work">Ask the person who sent it to check the link.</Message>;
  if (isError)
    return (
      <Message title="We could not find this gift">
        The link may be wrong, or your connection may have dropped.
        <Button variant="secondary" className="mt-5 w-full" onClick={() => refetch()}>
          Try again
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
        <div className="mb-5 flex justify-center">
          <Wordmark />
        </div>
        <section className="rounded-t-3xl bg-brand px-6 pt-8 pb-7 text-center text-on-brand">
          <h1 className="text-3xl font-bold break-words">
            {done ? `${amount} is yours` : "You already claimed this gift"}
          </h1>
          <p className="mt-2">Sent to your wallet, {shortAddress(recipient)}</p>
        </section>
        <div aria-hidden className="h-2.5 bg-ribbon" />
        <section className="grid gap-4 rounded-b-3xl bg-surface px-5 py-6 sm:px-6">
          <p>
            Open MetaMask to see it.
            {token !== ETH && ` If ${token.symbol} does not show up, look for it under your tokens.`}
          </p>
          <Notice>
            <strong>Keep it safe.</strong> MetaMask gives you a secret recovery phrase. Write it on paper. Anyone who asks
            you for it is trying to steal from you.
          </Notice>
          {url && (
            <a href={url} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center underline">
              See the transfer on Etherscan
            </a>
          )}
          {!done && (
            <Button variant="secondary" onClick={() => disconnect({})}>
              Use a different wallet
            </Button>
          )}
        </section>
      </div>
    );
  }
  if (bucket.closed) return <Message title="This gift is closed">The person who made it has taken it back.</Message>;
  if (bucket.claimedCount === bucket.giftCount)
    return <Message title="All the gifts are gone">Every gift in this bucket has been claimed.</Message>;

  async function finish(hash: Hash, recipient: Address) {
    setProgress(SENDING);
    const { logs, transactionHash } = await confirmed(config, hash);
    const paid = parseEventLogs({ abi: giftBucketsAbi, eventName: "GiftClaimed", logs, args: { bucketId, recipient } });
    if (!paid.length) throw new AppError("The gift was not sent. Please try again.");
    setDone({ hash: transactionHash, recipient });
  }

  async function claim(event: FormEvent) {
    event.preventDefault();
    setError("");
    setSigned(undefined);
    if (!looksComplete(password)) {
      setError("The password has six words. Check that you have all of them.");
      return;
    }
    try {
      setProgress("Checking the password");
      const recipient = await wallet.connect();
      if (await readContract(config, { ...contract, functionName: "hasClaimed", args: [bucketId, recipient] }))
        throw new AppError("This wallet has already claimed a gift from this bucket.");

      const account = await deriveClaimAccount(password, bucket!.salt);
      if (account.address !== bucket!.claimKey) throw new AppError(messageFor("WrongPassword"));
      const signature = await account.signTypedData(claimTypedData(bucketId, recipient));

      setProgress(SENDING);
      const result = await claimFromReserve(config, account, [bucketId, recipient, signature]);
      if (result.paid) return setDone({ hash: result.hash, recipient });
      setSigned({ recipient, signature, reason: result.reason });
    } catch (e) {
      setError(readableError(e));
      void refetch();
      void claimedBefore.refetch();
    } finally {
      setProgress("");
    }
  }

  async function payOwnFee({ recipient, signature }: Signed) {
    setError("");
    try {
      // The earlier claim may have arrived while this person was deciding. Then there is no fee to pay.
      setProgress("Checking whether your gift arrived");
      if (await readContract(config, { ...contract, functionName: "hasClaimed", args: [bucketId, recipient] }))
        return setDone({ recipient });
      if (getConnection(config).chainId !== chain.id) {
        setProgress(`Switch to ${chain.name}`);
        await switchChain(config, { chainId: chain.id });
      }
      setProgress("Confirm in MetaMask");
      const args = [bucketId, recipient, signature] as const;
      await finish(await writeContract(config, { ...contract, functionName: "claim", args }), recipient);
    } catch (e) {
      setError(readableError(e));
      void refetch();
      void claimedBefore.refetch();
    } finally {
      setProgress("");
    }
  }

  return (
    <div>
      <div className="mb-5 flex justify-center">
        <Wordmark />
      </div>
      <section className="rounded-t-3xl bg-brand px-6 pt-8 pb-7 text-center text-on-brand">
        <h1 className="text-lg font-semibold">You have a gift</h1>
        <p className="mt-1 text-4xl font-bold break-words">{amount}</p>
        {usd && <p className="mt-1">{usd}</p>}
      </section>
      <div aria-hidden className="h-2.5 bg-ribbon" />
      <section className="rounded-b-3xl bg-surface px-5 py-6 sm:px-6">
        {!wallet.hasWallet ? (
          <GetWallet />
        ) : !wallet.address ? (
          <>
            <h2 className="text-xl font-bold">Connect your wallet</h2>
            <p className="mt-1 mb-5 text-muted">Your gift goes straight to it. Next, you enter the password.</p>
            <ConnectWallet className="min-h-14 w-full" />
          </>
        ) : (
          <form onSubmit={claim} noValidate>
            <div className="mb-4 flex items-center justify-between gap-3 rounded-xl bg-sunken pl-4 text-sm">
              <span>
                Connected: <span className="font-semibold tabular-nums">{shortAddress(wallet.address)}</span>
              </span>
              <button
                type="button"
                disabled={Boolean(progress)}
                onClick={() => disconnect({})}
                className="min-h-12 rounded-xl px-4 font-semibold text-brand disabled:opacity-50"
              >
                Disconnect
              </button>
            </div>
            <label htmlFor={inputId} className="font-semibold">
              Gift password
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
                className="min-h-13 w-full rounded-xl border border-field-line bg-surface pr-18 pl-4 text-lg"
              />
              <button
                type="button"
                onClick={() => setVisible(!visible)}
                className="absolute inset-y-0 right-1 min-w-14 rounded-lg font-semibold text-brand"
                aria-label={visible ? "Hide password" : "Show password"}
              >
                {visible ? "Hide" : "Show"}
              </button>
            </div>
            <p id={`${inputId}help`} className="mt-1.5 text-sm text-muted">
              The six words you were sent.
            </p>
            <Button type="submit" busy={Boolean(progress)} disabled={!password.trim()} className="mt-4 min-h-14 w-full">
              <span aria-live="polite">{progress || "Claim gift"}</span>
            </Button>
            {progress === SENDING && (
              <p className="mt-2 text-center text-sm text-muted">
                This usually takes under a minute. Keep this page open.
              </p>
            )}
            {error && (
              <div className="mt-3">
                <Notice tone="error">{error}</Notice>
              </div>
            )}
            {signed && !progress && (
              <div className="mt-3 grid gap-3">
                <Notice>
                  {signed.reason === "empty"
                    ? "The money set aside for network fees has run out. Ask the person who sent this to add more, or pay the fee from your own wallet."
                    : "This is taking longer than usual. Your gift may still arrive, so reload this page in a few minutes to check. You can also pay the fee from your own wallet."}
                </Notice>
                <Button variant="secondary" onClick={() => payOwnFee(signed)}>
                  Pay the fee and claim
                </Button>
              </div>
            )}
          </form>
        )}
      </section>
      <p className="mx-auto mt-5 max-w-sm text-center text-sm text-muted">
        Never type your wallet&apos;s secret recovery phrase here. This page only needs the gift password.
      </p>
    </div>
  );
}

function GetWallet() {
  const step = "flex size-8 shrink-0 items-center justify-center rounded-full bg-sunken font-bold";
  return (
    <>
      <h2 className="text-xl font-bold">First, get a wallet</h2>
      <p className="mt-1 text-muted">MetaMask is a free app that holds your gift.</p>
      <ol className="mt-5 grid gap-6">
        <li className="flex gap-3">
          <span className={step}>1</span>
          <div className="flex-1">
            <p className="font-semibold">Install MetaMask and create a wallet</p>
            <p className="text-sm text-muted">Write down the recovery phrase it gives you. Never share it.</p>
            <ButtonLink href="https://metamask.io/download" target="_blank" rel="noreferrer" className="mt-3 w-full">
              Get MetaMask
            </ButtonLink>
          </div>
        </li>
        <li className="flex gap-3">
          <span className={step}>2</span>
          <div className="flex-1">
            <p className="font-semibold">Come back to this page</p>
            <p className="text-sm text-muted">Reload it once your wallet is ready.</p>
            <Button variant="secondary" className="mt-3 w-full" onClick={() => window.location.reload()}>
              Reload this page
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
      <div className="mb-6 flex justify-center">
        <Wordmark />
      </div>
      <h1 className="text-3xl font-bold">{title}</h1>
      <div className="mt-3 text-lg text-muted">{children}</div>
    </section>
  );
}
