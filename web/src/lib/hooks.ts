"use client";

import { useQuery } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import { type Address } from "viem";
import { useConnect, useConnection, useConnectors, useReadContract, useReadContracts } from "wagmi";
import { connect as connectTo } from "wagmi/actions";
import { giftBucketsAbi } from "./abi";
import { chain, contractAddress } from "./config";
import { AppError, contractErrorName } from "./errors";
import { readyForApp, wagmiConfig } from "./wagmi";

export const contract = { address: contractAddress, abi: giftBucketsAbi, chainId: chain.id } as const;

const noop = () => () => {};
/** False on the server and during hydration, so wallet detection never causes a mismatch. */
export const useMounted = () => useSyncExternalStore(noop, () => true, () => false);

export function useWallet() {
  const mounted = useMounted();
  const { address, chainId, status } = useConnection();
  const connectors = useConnectors();
  const { mutateAsync, isPending } = useConnect();

  const app = connectors.find((c) => c.id === "metaMaskSDK"); // only set up in a phone's own browser
  const discovered = connectors.filter((c) => c.id !== "injected" && c !== app);
  const preferred = discovered.find((c) => c.id.startsWith("io.metamask")) ?? discovered[0];
  const hasInjected = mounted && "ethereum" in window;
  const connector = preferred ?? (hasInjected ? connectors.find((c) => c.id === "injected") : app);

  return {
    ready: mounted && status !== "reconnecting",
    address: mounted ? address : undefined,
    chainId,
    isConnecting: isPending,
    hasWallet: mounted && Boolean(connector),
    /** Asks the MetaMask app to connect. Only there when the wallet is the app, reached from a phone's own browser. */
    askApp:
      mounted && app && connector === app
        ? async () => {
            await readyForApp;
            // Whoever asks is not connected, so what an unfinished request leaves behind can go on the next visit.
            await wagmiConfig.storage?.removeItem("recentConnectorId");
            await connectTo(wagmiConfig, { connector: app });
          }
        : undefined,
    async connect(): Promise<Address> {
      if (address) return address;
      if (!connector) throw new AppError("noWallet");
      const { accounts } = await mutateAsync({ connector });
      return accounts[0] as Address;
    },
  };
}

/** `missing` is the network's own answer. `failed` only means nothing could be loaded yet, and it keeps trying. */
export function useBucket(id: bigint | undefined) {
  const { data, error, refetch } = useReadContract({
    ...contract,
    functionName: "getBucket",
    args: [id ?? BigInt(0)],
    query: { enabled: id !== undefined, refetchInterval: 8_000, retry: 1 },
  });
  const missing = !data && contractErrorName(error) === "UnknownBucket";
  return { data, missing, failed: !data && !missing && Boolean(error), refetch };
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
    failed: !items && (ids.isError || buckets.isError),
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
