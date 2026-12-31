"use client";

import Link from "next/link";
import { ETH, pathTo, tokenOf } from "@/lib/config";
import { useMyBuckets, usePrices, useWallet } from "@/lib/hooks";
import { bucketStatus } from "@/lib/status";
import { useLang } from "./language";
import { Button, ButtonLink, GiftSlots, Notice, Skeleton } from "./ui";

export function BucketList() {
  const { t, formatAmount, formatUsd } = useLang();
  const { address } = useWallet();
  const { items, isError, retry } = useMyBuckets(address);
  const prices = usePrices();

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">{t.list.title}</h1>
        {Boolean(items?.length) && <ButtonLink href={pathTo("/new")}>{t.list.create}</ButtonLink>}
      </div>

      {isError ? (
        <div className="mt-6 grid gap-3 sm:justify-start">
          <Notice tone="error">{t.list.failed}</Notice>
          <Button variant="secondary" onClick={() => retry()}>
            {t.list.retry}
          </Button>
        </div>
      ) : !items ? (
        <div className="mt-6 grid gap-3">
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
        </div>
      ) : items.length === 0 ? (
        <div className="mt-6 rounded-2xl bg-sunken p-6 sm:p-10">
          <h2 className="text-xl font-bold">{t.list.first}</h2>
          <p className="mt-2 max-w-prose text-muted">
            {t.list.firstText(formatAmount(BigInt(10) ** BigInt(16), ETH))}
          </p>
          <ButtonLink href={pathTo("/new")} className="mt-5">
            {t.list.create}
          </ButtonLink>
        </div>
      ) : (
        <ul className="mt-6 divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
          {items.map((bucket) => {
            const token = tokenOf(bucket.token);
            const status = bucketStatus(bucket);
            const left = bucket.closed
              ? BigInt(0)
              : bucket.amountPerGift * BigInt(bucket.giftCount - bucket.claimedCount);
            return (
              <li key={bucket.id.toString()}>
                <Link
                  href={pathTo(`/buckets/${bucket.id}`)}
                  className="grid gap-3 p-4 transition-colors duration-150 hover:bg-sunken/60 focus-visible:-outline-offset-2 sm:grid-cols-[1fr_12rem_9rem] sm:items-center sm:gap-6 sm:p-5"
                >
                  <div>
                    <p className="text-lg font-semibold">
                      {bucket.giftCount} × {formatAmount(bucket.amountPerGift, token)}
                    </p>
                    <p className="text-sm text-muted">
                      {t.bucket(bucket.id)} · {t.status[status]}
                    </p>
                  </div>
                  <div className="grid gap-1.5">
                    <GiftSlots total={bucket.giftCount} claimed={bucket.claimedCount} closed={bucket.closed} />
                    <p className="text-sm text-muted">
                      {t.claimedOf(bucket.claimedCount, bucket.giftCount)}
                    </p>
                  </div>
                  <div className="text-sm sm:text-right">
                    <p className="font-semibold">{t.left(formatAmount(left, token))}</p>
                    {left > BigInt(0) && (
                      <p className="text-muted">{formatUsd(left, token, prices?.[token.symbol])}</p>
                    )}
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
