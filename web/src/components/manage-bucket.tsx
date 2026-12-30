"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import { useState } from "react";
import { useConfig, usePublicClient } from "wagmi";
import { getConnection, switchChain, waitForTransactionReceipt, writeContract } from "wagmi/actions";
import { ETH, chain, deployBlock, explorerAddress, tokenOf } from "@/lib/config";
import { AppError, readableError } from "@/lib/errors";
import { formatAmount, formatUsd, shortAddress } from "@/lib/format";
import { contract, parseBucketId, useBucket, usePrices, useWallet } from "@/lib/hooks";
import { recallPassword } from "@/lib/session";
import { bucketStatus } from "@/lib/status";
import { Button, ButtonLink, CopyButton, GiftSlots, Notice, Skeleton } from "./ui";

export function ManageBucket({ id: idText }: { id: string }) {
  const id = parseBucketId(idText);
  const router = useRouter();
  const config = useConfig();
  const { address } = useWallet();
  const { data: bucket, isError, refetch } = useBucket(id);
  const prices = usePrices();
  const [confirming, setConfirming] = useState(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");

  if (id === undefined || isError || (bucket && bucket.creator.toLowerCase() !== address?.toLowerCase())) {
    return (
      <section className="max-w-xl">
        <h1 className="text-2xl font-bold">This bucket is not in your list</h1>
        <p className="mt-2 text-muted">
          Only the wallet that created a bucket can manage it. Check that the right wallet is connected.
        </p>
        <ButtonLink href="/" className="mt-5">
          See my buckets
        </ButtonLink>
      </section>
    );
  }
  if (!bucket) return <Skeleton className="h-72" />;

  const bucketId = id;
  const token = tokenOf(bucket.token) ?? ETH;
  const status = bucketStatus(bucket);
  const open = status === "Open";
  const left = open ? bucket.amountPerGift * BigInt(bucket.giftCount - bucket.claimedCount) : BigInt(0);

  async function withdraw() {
    setError("");
    try {
      if (getConnection(config).chainId !== chain.id) {
        setProgress(`Switch to ${chain.name}`);
        await switchChain(config, { chainId: chain.id });
      }
      setProgress("Confirm in your wallet");
      const hash = await writeContract(config, { ...contract, functionName: "withdraw", args: [bucketId] });
      setProgress("Withdrawing");
      const receipt = await waitForTransactionReceipt(config, { hash, chainId: chain.id });
      if (receipt.status !== "success") throw new AppError("The network rejected the withdrawal. Please try again.");
      await refetch();
      setConfirming(false);
      router.refresh();
    } catch (e) {
      setError(readableError(e));
    } finally {
      setProgress("");
    }
  }

  return (
    <>
      <Link href="/" className="inline-flex min-h-11 items-center font-semibold text-brand hover:underline">
        ← My buckets
      </Link>
      <h1 className="mt-1 text-2xl font-bold sm:text-3xl">
        {bucket.giftCount} × {formatAmount(bucket.amountPerGift, token)}
      </h1>
      <p className="mt-1 text-muted">
        Bucket {bucketId.toString()} · {status}
      </p>

      <div className="mt-6 grid gap-8 lg:grid-cols-[1fr_20rem] lg:gap-10">
        <div className="grid content-start gap-8">
          <section aria-label="Progress">
            <GiftSlots total={bucket.giftCount} claimed={bucket.claimedCount} closed={bucket.closed} />
            <div className="mt-3 flex flex-wrap justify-between gap-x-6 gap-y-1">
              <p className="font-semibold">
                {bucket.claimedCount} of {bucket.giftCount} claimed
              </p>
              <p className="text-muted">
                {formatAmount(left, token)} left
                {left > BigInt(0) && prices?.[token.symbol] ? `, ${formatUsd(left, token, prices[token.symbol])}` : ""}
              </p>
            </div>
          </section>
          <Claims bucketId={bucketId} claimedCount={bucket.claimedCount} />
          {open && (
            <section className="border-t border-line pt-6">
              <h2 className="text-lg font-bold">Take back what is left</h2>
              <p className="mt-1 max-w-prose text-muted">
                This closes the bucket for good. {formatAmount(left, token)} returns to your wallet and nobody else can
                claim.
              </p>
              <div className="mt-4 grid gap-3 sm:flex">
                {confirming ? (
                  <>
                    <Button variant="danger" busy={Boolean(progress)} onClick={withdraw}>
                      {progress || `Withdraw ${formatAmount(left, token)}`}
                    </Button>
                    <Button variant="secondary" disabled={Boolean(progress)} onClick={() => setConfirming(false)}>
                      Keep it open
                    </Button>
                  </>
                ) : (
                  <Button variant="secondary" onClick={() => setConfirming(true)}>
                    Close and withdraw
                  </Button>
                )}
              </div>
              {error && (
                <div className="mt-3">
                  <Notice tone="error">{error}</Notice>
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

function Share({ bucketId }: { bucketId: bigint }) {
  const link = `${window.location.origin}/gift/${bucketId}`;
  const [password] = useState(() => recallPassword(bucketId));
  const qr = useQuery({
    queryKey: ["qr", link],
    queryFn: () => QRCode.toDataURL(link, { margin: 2, width: 480 }),
    staleTime: Infinity,
  });
  return (
    <section className="order-first h-fit rounded-2xl bg-sunken p-5 lg:order-none">
      <h2 className="text-lg font-bold">Share this gift</h2>
      <p className="mt-1 text-sm text-muted">Send the link and the password in separate messages.</p>
      {qr.data && (
        // eslint-disable-next-line @next/next/no-img-element -- generated data URL, nothing to optimize
        <img src={qr.data} alt="QR code for the gift link" className="mx-auto mt-4 w-44 rounded-xl lg:w-full" />
      )}
      <p className="mt-4 text-sm break-all select-all" data-testid="gift-link">
        {link}
      </p>
      <CopyButton value={link} label="Copy link" className="mt-2 w-full" />
      {password ? (
        <>
          <p className="mt-4 font-semibold break-words select-all">{password}</p>
          <CopyButton value={password} label="Copy password" className="mt-2 w-full" />
          <p className="mt-2 text-sm text-muted">Shown until you close this tab.</p>
        </>
      ) : (
        <p className="mt-4 text-sm text-muted">Use the password you saved. This site does not keep a copy.</p>
      )}
    </section>
  );
}

function Claims({ bucketId, claimedCount }: { bucketId: bigint; claimedCount: number }) {
  const client = usePublicClient({ chainId: chain.id });
  const claims = useQuery({
    queryKey: ["claims", bucketId.toString(), claimedCount],
    enabled: claimedCount > 0 && Boolean(client),
    retry: 1,
    queryFn: () =>
      client!.getContractEvents({
        address: contract.address,
        abi: contract.abi,
        eventName: "GiftClaimed",
        args: { bucketId },
        fromBlock: deployBlock,
      }),
  });
  return (
    <section>
      <h2 className="text-lg font-bold">Claimed by</h2>
      {claimedCount === 0 ? (
        <p className="mt-1 text-muted">Nobody yet. Wallets appear here as people claim.</p>
      ) : claims.isError ? (
        <p className="mt-1 text-muted">The list of wallets could not be loaded. The count above is still correct.</p>
      ) : !claims.data ? (
        <Skeleton className="mt-3 h-12" />
      ) : (
        <ul className="mt-2 divide-y divide-line">
          {claims.data.map(({ args, transactionHash }) => {
            const wallet = args.recipient ?? "";
            const url = explorerAddress(wallet);
            return (
              <li key={transactionHash} className="flex min-h-12 items-center tabular-nums">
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
