"use client";

import { type FormEvent, type ReactNode, useId, useState } from "react";
import type { Address, Hash, Hex } from "viem";
import { useConfig, useReadContract } from "wagmi";
import { getConnection, readContract, switchChain, waitForTransactionReceipt, writeContract } from "wagmi/actions";
import { ETH, chain, explorerTx, isConfigured, tokenOf } from "@/lib/config";
import { AppError, messageFor, readableError } from "@/lib/errors";
import { formatAmount, formatUsd, shortAddress } from "@/lib/format";
import { contract, parseBucketId, useBucket, useMounted, usePrices, useWallet } from "@/lib/hooks";
import { claimTypedData, deriveClaimAccount, looksComplete } from "@/lib/password";
import { Button, Notice, Skeleton, Wordmark } from "./ui";

type Signed = { recipient: Address; signature: Hex };

export function ClaimGift({ id: idText }: { id: string }) {
  const id = parseBucketId(idText);
  const inputId = useId();
  const config = useConfig();
  const wallet = useWallet();
  const prices = usePrices();
  const { data: bucket, isError, refetch } = useBucket(id);
  const claimedBefore = useReadContract({
    ...contract,
    functionName: "hasClaimed",
    args: id !== undefined && wallet.address ? [id, wallet.address] : undefined,
    query: { enabled: isConfigured && id !== undefined && Boolean(wallet.address) },
  });

  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const [signed, setSigned] = useState<Signed>(); // set when free claims are down and the person may pay the fee
  const [done, setDone] = useState<{ hash?: Hash; recipient: Address }>();

  if (id === undefined || !isConfigured)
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
  const token = tokenOf(bucket.token) ?? ETH;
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
        </section>
      </div>
    );
  }
  if (bucket.closed) return <Message title="This gift is closed">The person who made it has taken it back.</Message>;
  if (bucket.claimedCount === bucket.giftCount)
    return <Message title="All the gifts are gone">Every gift in this bucket has been claimed.</Message>;

  async function finish(hash: Hash, recipient: Address) {
    setProgress("Sending your gift");
    const receipt = await waitForTransactionReceipt(config, { hash, chainId: chain.id });
    if (receipt.status !== "success") {
      await refetch();
      throw new AppError("The gift was not sent. Please try again.");
    }
    setDone({ hash, recipient });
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
      setProgress("Say yes in MetaMask");
      const recipient = await wallet.connect();
      if (await readContract(config, { ...contract, functionName: "hasClaimed", args: [bucketId, recipient] }))
        throw new AppError("This wallet has already claimed a gift from this bucket.");

      setProgress("Checking the password");
      const account = await deriveClaimAccount(password, bucket!.salt);
      if (account.address !== bucket!.claimKey) throw new AppError(messageFor("WrongPassword"));
      const signature = await account.signTypedData(claimTypedData(bucketId, recipient));

      setProgress("Sending your gift");
      const response = await fetch("/api/claim", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bucketId: bucketId.toString(), recipient, signature }),
      });
      const result: { hash?: Hash; error?: string } = await response.json().catch(() => ({}));
      if (result.hash) return await finish(result.hash, recipient);
      if (response.status === 429) throw new AppError("Too many tries. Wait a minute, then try again.");
      if (response.status === 409) throw new AppError("Your gift is already on its way. Give it a minute.");
      const known = messageFor(result.error);
      if (known) {
        await refetch();
        throw new AppError(known);
      }
      setSigned({ recipient, signature });
    } catch (e) {
      setError(readableError(e));
    } finally {
      setProgress("");
    }
  }

  async function payOwnFee({ recipient, signature }: Signed) {
    setError("");
    try {
      if (getConnection(config).chainId !== chain.id) {
        setProgress(`Switch to ${chain.name}`);
        await switchChain(config, { chainId: chain.id });
      }
      setProgress("Confirm in MetaMask");
      const args = [bucketId, recipient, signature] as const;
      await finish(await writeContract(config, { ...contract, functionName: "claim", args }), recipient);
    } catch (e) {
      setError(readableError(e));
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
        {wallet.hasWallet ? (
          <form onSubmit={claim} noValidate>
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
            {error && (
              <div className="mt-3">
                <Notice tone="error">{error}</Notice>
              </div>
            )}
            {signed && !progress && (
              <div className="mt-3 grid gap-3">
                <Notice>
                  Free claiming is not available right now. Try again later, or pay the network fee from your own wallet.
                </Notice>
                <Button variant="secondary" onClick={() => payOwnFee(signed)}>
                  Pay the fee and claim
                </Button>
              </div>
            )}
          </form>
        ) : (
          <GetWallet />
        )}
      </section>
      <p className="mx-auto mt-5 max-w-sm text-center text-sm text-muted">
        Never type your wallet&apos;s secret recovery phrase here. This page only needs the gift password.
      </p>
    </div>
  );
}

function GetWallet() {
  const mounted = useMounted();
  const phone = mounted && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  const here = mounted ? `${window.location.host}${window.location.pathname}` : "";
  const step = "flex size-8 shrink-0 items-center justify-center rounded-full bg-sunken font-bold";
  const action =
    "mt-3 inline-flex min-h-12 w-full items-center justify-center rounded-xl px-5 text-base font-semibold transition-colors";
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
            <a
              href="https://metamask.io/download"
              target="_blank"
              rel="noreferrer"
              className={`${action} bg-brand text-on-brand hover:bg-brand-hover`}
            >
              Get MetaMask
            </a>
          </div>
        </li>
        <li className="flex gap-3">
          <span className={step}>2</span>
          <div className="flex-1">
            <p className="font-semibold">{phone ? "Open this gift in MetaMask" : "Come back to this page"}</p>
            <p className="text-sm text-muted">
              {phone ? "Come back here once your wallet is ready." : "Reload it once your wallet is ready."}
            </p>
            {phone ? (
              <a
                href={`https://link.metamask.io/dapp/${here}`}
                className={`${action} border border-field-line hover:bg-sunken`}
              >
                Open in MetaMask
              </a>
            ) : (
              <button
                type="button"
                onClick={() => window.location.reload()}
                className={`${action} border border-field-line hover:bg-sunken`}
              >
                Reload this page
              </button>
            )}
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
