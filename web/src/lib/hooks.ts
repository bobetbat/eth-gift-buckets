"use client";

import { useQuery } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import { type Address } from "viem";
import { useConnect, useConnection, useConnectors, useReadContract, useReadContracts } from "wagmi";
import { giftBucketsAbi } from "./abi";
import { chain, contractAddress } from "./config";
import { AppError } from "./errors";

export const contract = { address: contractAddress, abi: giftBucketsAbi, chainId: chain.id } as const;

const noop = () => () => {};
/** False on the server and during hydration, so wallet detection never causes a mismatch. */
export const useMounted = () => useSyncExternalStore(noop, () => true, () => false);

export function useWallet() {
  const mounted = useMounted();
  const { address, chainId, status } = useConnection();
  const connectors = useConnectors();
  const { mutateAsync, isPending } = useConnect();

  const discovered = connectors.filter((c) => c.id !== "injected");
  const preferred = discovered.find((c) => c.id.startsWith("io.metamask")) ?? discovered[0];
  const hasInjected = mounted && "ethereum" in window;
  const connector = preferred ?? (hasInjected ? connectors.find((c) => c.id === "injected") : undefined);

  return {
    ready: mounted && status !== "reconnecting",
    address: mounted ? address : undefined,
    chainId,
    isConnecting: isPending,
    hasWallet: mounted && Boolean(connector),
    async connect(): Promise<Address> {
      if (address) return address;
      if (!connector) throw new AppError("No wallet was found in this browser. Install MetaMask first.");
      const { accounts } = await mutateAsync({ connector });
      return accounts[0] as Address;
    },
  };
}

export function useBucket(id: bigint | undefined) {
  return useReadContract({
    ...contract,
    functionName: "getBucket",
    args: [id ?? BigInt(0)],
    query: { enabled: id !== undefined, refetchInterval: 8_000, retry: 1 },
  });
}

export function useMyBuckets(creator: Address | undefined) {
  const ids = useReadContract({
    ...contract,
    functionName: "bucketIdsOf",
    args: creator && [creator],
    query: { enabled: Boolean(creator) },
  });
  const buckets = useReadContracts({
    contracts: (ids.data ?? []).map((id) => ({ ...contract, functionName: "getBucket", args: [id] }) as const),
    allowFailure: false,
    query: { enabled: Boolean(ids.data?.length), refetchInterval: 10_000 },
  });
  const items = ids.data?.length === 0 ? [] : ids.data && buckets.data?.map((b, i) => ({ id: ids.data[i], ...b }));
  return {
    items: items?.toReversed(),
    isError: ids.isError || buckets.isError,
    retry: () => (ids.isError ? ids.refetch() : buckets.refetch()),
  };
}

/** Dollar prices are display only. When they fail to load, the app simply leaves dollars out. */
export function usePrices() {
  return useQuery({
    queryKey: ["prices"],
    queryFn: async (): Promise<Record<string, number>> => {
      const response = await fetch("/api/prices");
      if (!response.ok) throw new Error("prices unavailable");
      return response.json();
    },
    refetchInterval: 60_000,
    staleTime: 60_000,
  }).data;
}

export function parseBucketId(value: string): bigint | undefined {
  return /^[1-9]\d{0,30}$/.test(value) ? BigInt(value) : undefined;
}

/** On a phone, MetaMask only works with pages opened inside its own app. This link opens the current page there. */
export function useMetaMaskLink(): string | undefined {
  const mounted = useMounted();
  if (!mounted || !/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) return undefined;
  return `https://link.metamask.io/dapp/${window.location.host}${window.location.pathname}`;
}
