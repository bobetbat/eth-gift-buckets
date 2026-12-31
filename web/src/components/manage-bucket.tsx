"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import { type FormEvent, useEffect, useState } from "react";
import type { Address, Hex } from "viem";
import { useBalance, useConfig, useReadContract } from "wagmi";
import { getConnection, sendTransaction, switchChain, writeContract } from "wagmi/actions";
import { ETH, chain, explorerAddress, pathTo, tokenOf } from "@/lib/config";
import { AppError } from "@/lib/errors";
import { claimFeeReserve, returnReserve } from "@/lib/fees";
import { shortAddress } from "@/lib/format";
import { contract, parseBucketId, useBucket, usePrices, useWallet } from "@/lib/hooks";
import { deriveClaimAccount } from "@/lib/password";
import { recallPassword } from "@/lib/session";
import { bucketStatus } from "@/lib/status";
import { Unconfirmed, confirmed } from "@/lib/tx";
import { useLang } from "./language";
import { Button, ButtonLink, CopyButton, ErrorNotice, GiftSlots, Notice, Skeleton } from "./ui";

export function ManageBucket({ id: idText }: { id: string }) {
  const { t, formatAmount, formatUsd } = useLang();
  const id = parseBucketId(idText);
  const router = useRouter();
  const config = useConfig();
  const { address } = useWallet();
  const { data: bucket, missing, failed, refetch } = useBucket(id);
  const prices = usePrices();
  const [confirming, setConfirming] = useState(false);
  const [progress, setProgress] = useState<"switch" | "confirm" | "withdrawing">();
  const [error, setError] = useState<unknown>();

  if (failed)
    return (
      <div className="grid gap-3 sm:justify-start">
        <Notice tone="error">{t.list.failed}</Notice>
        <Button variant="secondary" onClick={() => refetch()}>
          {t.list.retry}
        </Button>
      </div>
    );
  if (id === undefined || missing || (bucket && bucket.creator.toLowerCase() !== address?.toLowerCase())) {
    return (
      <section className="max-w-xl">
        <h1 className="text-2xl font-bold">{t.manage.notYours}</h1>
        <p className="mt-2 text-muted">
          {t.manage.notYoursText}
        </p>
        <ButtonLink href={pathTo("/")} className="mt-5">
          {t.manage.seeMine}
        </ButtonLink>
      </section>
    );
  }
  if (!bucket) return <Skeleton className="h-72" />;

  const bucketId = id;
  const token = tokenOf(bucket.token);
  const status = bucketStatus(bucket);
  const open = status === "open";
  const left = open ? bucket.amountPerGift * BigInt(bucket.giftCount - bucket.claimedCount) : BigInt(0);

  async function withdraw() {
    setError(undefined);
    try {
      if (getConnection(config).chainId !== chain.id) {
        setProgress("switch");
        await switchChain(config, { chainId: chain.id });
      }
      setProgress("confirm");
      const hash = await writeContract(config, { ...contract, functionName: "withdraw", args: [bucketId] });
      setProgress("withdrawing");
      await confirmed(config, hash);
      await refetch();
      setConfirming(false);
      router.refresh();
    } catch (e) {
      setError(e);
    } finally {
      setProgress(undefined);
    }
  }

  const steps = { switch: t.switchTo(chain.name), confirm: t.confirmInWallet, withdrawing: t.manage.withdrawing };

  return (
    <>
      <Link href={pathTo("/")} className="inline-flex min-h-11 items-center font-semibold text-brand hover:underline">
        ← {t.manage.back}
      </Link>
      <h1 className="mt-1 text-2xl font-bold sm:text-3xl">
        {bucket.giftCount} × {formatAmount(bucket.amountPerGift, token)}
      </h1>
      <p className="mt-1 text-muted">
        {t.bucket(bucketId)} · {t.status[status]}
      </p>

      <div className="mt-6 grid gap-8 lg:grid-cols-[1fr_20rem] lg:gap-10">
        <div className="grid content-start gap-8">
          <section aria-label={t.manage.progress}>
            <GiftSlots total={bucket.giftCount} claimed={bucket.claimedCount} closed={bucket.closed} />
            <div className="mt-3 flex flex-wrap justify-between gap-x-6 gap-y-1">
              <p className="font-semibold">
                {t.claimedOf(bucket.claimedCount, bucket.giftCount)}
              </p>
              <p className="text-muted">
                {t.left(formatAmount(left, token))}
                {left > BigInt(0) && prices?.[token.symbol] ? `, ${formatUsd(left, token, prices[token.symbol])}` : ""}
              </p>
            </div>
          </section>
          <Claims bucketId={bucketId} claimedCount={bucket.claimedCount} />
          <ClaimFees
            bucketId={bucketId}
            claimKey={bucket.claimKey}
            salt={bucket.salt}
            creator={bucket.creator}
            claimsLeft={open ? bucket.giftCount - bucket.claimedCount : 0}
          />
          {open && (
            <section className="border-t border-line pt-6">
              <h2 className="text-lg font-bold">{t.manage.withdrawTitle}</h2>
              <p className="mt-1 max-w-prose text-muted">
                {t.manage.withdrawText(formatAmount(left, token))}
              </p>
              <div className="mt-4 grid gap-3 sm:flex">
                {confirming ? (
                  <>
                    <Button variant="danger" busy={Boolean(progress)} onClick={withdraw}>
                      {progress ? steps[progress] : t.manage.withdraw(formatAmount(left, token))}
                    </Button>
                    <Button variant="secondary" disabled={Boolean(progress)} onClick={() => setConfirming(false)}>
                      {t.manage.keepOpen}
                    </Button>
                  </>
                ) : (
                  <Button variant="secondary" onClick={() => setConfirming(true)}>
                    {t.manage.close}
                  </Button>
                )}
              </div>
              {error !== undefined && (
                <div className="mt-3">
                  <ErrorNotice error={error} />
                </div>
              )}
            </section>
          )}
        </div>
        {open && <Share bucketId={bucketId} />}
      </div>
    </>
  );
}

type ClaimFeesProps = { bucketId: bigint; claimKey: Address; salt: Hex; creator: Address; claimsLeft: number };

/** The ETH that pays for claims. It sits on the bucket's claim key, so taking it back needs the gift password. */
function ClaimFees({ bucketId, claimKey, salt, creator, claimsLeft }: ClaimFeesProps) {
  const { t, formatBalance } = useLang();
  const config = useConfig();
  const balance = useBalance({ address: claimKey, chainId: chain.id, query: { refetchInterval: 10_000 } });
  const perGift = useQuery({ queryKey: ["claim-fee-reserve"], queryFn: () => claimFeeReserve(config) }).data;
  const [password, setPassword] = useState(() => recallPassword(bucketId) ?? "");
  const [progress, setProgress] = useState<"switch" | "confirm" | "adding" | "password" | "returning">();
  const [error, setError] = useState<unknown>();
  const [unconfirmed, setUnconfirmed] = useState(false); // hides the button, so nobody pays twice
  const held = balance.data?.value;
  if (held === undefined || perGift === undefined) return null;

  const needed = perGift * BigInt(claimsLeft);
  const low = held * BigInt(2) < needed;
  const worthReturning = claimsLeft === 0 && held > perGift / BigInt(20);
  if (claimsLeft === 0 && !worthReturning) return null;

  async function run(action: () => Promise<void>) {
    setError(undefined);
    try {
      await action();
      await balance.refetch();
    } catch (e) {
      setError(e);
      if (e instanceof Unconfirmed) setUnconfirmed(true);
    } finally {
      setProgress(undefined);
    }
  }

  const topUp = () =>
    run(async () => {
      if (getConnection(config).chainId !== chain.id) {
        setProgress("switch");
        await switchChain(config, { chainId: chain.id });
      }
      setProgress("confirm");
      const hash = await sendTransaction(config, { to: claimKey, value: needed - held, chainId: chain.id });
      setProgress("adding");
      await confirmed(config, hash);
    });

  const takeBack = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      setProgress("password");
      const account = await deriveClaimAccount(password, salt);
      if (account.address !== claimKey) throw new AppError("wrongBucketPassword");
      setProgress("returning");
      await returnReserve(config, account, creator);
    });
  };

  const steps = {
    switch: t.switchTo(chain.name),
    confirm: t.confirmInWallet,
    adding: t.manage.addingFees,
    password: t.checkingPassword,
    returning: t.manage.returningFees,
  };

  return (
    <section className="border-t border-line pt-6">
      <h2 className="text-lg font-bold">{t.manage.feesTitle}</h2>
      <p className="mt-1 max-w-prose text-muted">
        {(claimsLeft > 0 ? t.manage.feesHeld : t.manage.feesUnused)(formatBalance(held, ETH))}
      </p>
      {claimsLeft > 0 && low && (
        <div className="mt-3 grid justify-items-start gap-3">
          <Notice>{t.manage.feesLow}</Notice>
          {!unconfirmed && (
            <Button variant="secondary" busy={Boolean(progress)} onClick={topUp}>
              {progress ? steps[progress] : t.manage.addFees(formatBalance(needed - held, ETH))}
            </Button>
          )}
        </div>
      )}
      {worthReturning && (
        <form onSubmit={takeBack} className="mt-3 grid max-w-md gap-3">
          <label className="grid gap-1.5 font-semibold">
            {t.giftPassword}
            <input
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoCapitalize="none"
              autoComplete="off"
              spellCheck={false}
              className="min-h-12 w-full rounded-xl border border-field-line bg-surface px-4 text-lg font-normal"
            />
          </label>
          <Button type="submit" variant="secondary" busy={Boolean(progress)} disabled={!password.trim()}>
            {progress ? steps[progress] : t.manage.returnFees}
          </Button>
        </form>
      )}
      {error !== undefined && (
        <div className="mt-3">
          <ErrorNotice error={error} />
        </div>
      )}
    </section>
  );
}

function Share({ bucketId }: { bucketId: bigint }) {
  const { t } = useLang();
  const link = `${window.location.origin}${pathTo(`/gift/${bucketId}`)}`;
  const [password] = useState(() => recallPassword(bucketId));
  const qr = useQuery({
    queryKey: ["qr", link],
    queryFn: () => QRCode.toDataURL(link, { margin: 2, width: 480 }),
    staleTime: Infinity,
  });
  return (
    <section className="order-first h-fit rounded-2xl bg-sunken p-5 lg:order-none">
      <h2 className="text-lg font-bold">{t.manage.shareTitle}</h2>
      <p className="mt-1 text-sm text-muted">{t.manage.shareText}</p>
      {qr.data && (
        // eslint-disable-next-line @next/next/no-img-element -- generated data URL, nothing to optimize
        <img src={qr.data} alt={t.manage.qr} className="mx-auto mt-4 w-44 rounded-xl lg:w-full" />
      )}
      <p className="mt-4 text-sm break-all select-all" data-testid="gift-link">
        {link}
      </p>
      <CopyButton value={link} label={t.manage.copyLink} className="mt-2 w-full" />
      {password ? (
        <>
          <p className="mt-4 font-semibold break-words select-all">{password}</p>
          <CopyButton value={password} label={t.copyPassword} className="mt-2 w-full" />
          <p className="mt-2 text-sm text-muted">{t.manage.passwordShown}</p>
        </>
      ) : (
        <p className="mt-4 text-sm text-muted">{t.manage.passwordGone}</p>
      )}
    </section>
  );
}

function Claims({ bucketId, claimedCount }: { bucketId: bigint; claimedCount: number }) {
  const { t } = useLang();
  const claims = useReadContract({
    ...contract,
    functionName: "recipientsOf",
    args: [bucketId],
    query: { enabled: claimedCount > 0, retry: 1 },
  });
  const { refetch } = claims;
  useEffect(() => {
    if (claimedCount > 0) void refetch();
  }, [claimedCount, refetch]);
  return (
    <section>
      <h2 className="text-lg font-bold">{t.manage.claimedBy}</h2>
      {claimedCount === 0 ? (
        <p className="mt-1 text-muted">{t.manage.nobody}</p>
      ) : claims.isError ? (
        <p className="mt-1 text-muted">{t.manage.claimsFailed}</p>
      ) : !claims.data ? (
        <Skeleton className="mt-3 h-12" />
      ) : (
        <ul className="mt-2 divide-y divide-line">
          {claims.data.map((wallet) => {
            const url = explorerAddress(wallet);
            return (
              <li key={wallet} className="flex min-h-12 items-center tabular-nums">
                {url ? (
                  <a href={url} target="_blank" rel="noreferrer" className="font-semibold text-brand underline">
                    {shortAddress(wallet)}
                  </a>
                ) : (
                  <span title={wallet}>{shortAddress(wallet)}</span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
