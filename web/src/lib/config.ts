import { type Address, type Chain, defineChain, zeroAddress } from "viem";
import { mainnet, sepolia } from "viem/chains";

export type Token = { symbol: string; name: string; address: Address; decimals: number; unknown?: true };
type Network = { chain: Chain; contractAddress: Address; tokens: Token[] };

export const ETH: Token = { symbol: "ETH", name: "Ether", address: zeroAddress, decimals: 18 };
const usdc = (address: Address): Token => ({ symbol: "USDC", name: "USD Coin", address, decimals: 6 });
const usdt = (address: Address): Token => ({ symbol: "USDT", name: "Tether", address, decimals: 6 });

/** Free public servers, asked in this order. Each has to answer browsers without a key. */
const servedBy = (chain: Chain, ...http: string[]): Chain => ({ ...chain, rpcUrls: { default: { http } } });

/** Each token list must match the one its contract was deployed with. */
const live: Network = {
  chain: servedBy(
    mainnet,
    "https://ethereum-rpc.publicnode.com",
    "https://ethereum-public.nodies.app",
    "https://ethereum.public.blockpi.network/v1/rpc/public",
    "https://public-eth.nownodes.io",
    "https://mainnet.rpc.buidlguidl.com",
    "https://rpc.sentio.xyz/mainnet",
    "https://ethereum.rpc.thirdweb.com",
  ),
  contractAddress: "0x1683d24D6b8062A7696226b6B735750B44020d90",
  tokens: [
    ETH,
    usdc("0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48"),
    usdt("0xdAC17F958D2ee523a2206206994597C13D831ec7"),
  ],
};
const testnet: Network = {
  chain: servedBy(
    sepolia,
    "https://ethereum-sepolia-rpc.publicnode.com",
    "https://ethereum-sepolia-public.nodies.app",
    "https://sepolia.drpc.org",
    "https://rpc.sepolia.ethpandaops.io",
    "https://sepolia.rpc.sentio.xyz",
  ),
  contractAddress: "0x556b7091E8F74544BDeBEd02BF3f153854934BA8",
  tokens: [ETH, usdc("0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238")],
};

/** `yarn local` sets these to use a throwaway network in place of mainnet. */
const localRpc = process.env.NEXT_PUBLIC_LOCAL_RPC_URL;
const main: Network = localRpc
  ? {
      chain: defineChain({
        id: 31337,
        name: "Local test network",
        nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
        rpcUrls: { default: { http: [localRpc] } },
      }),
      contractAddress: process.env.NEXT_PUBLIC_LOCAL_CONTRACT as Address,
      tokens: [
        ETH,
        usdc(process.env.NEXT_PUBLIC_LOCAL_USDC as Address),
        usdt(process.env.NEXT_PUBLIC_LOCAL_USDT as Address),
      ],
    }
  : live;

/**
 * Testnet pages are the same pages under /testnet, so a gift link always names its network. The network is fixed when
 * the page loads, and changing it always loads a new page. The server cannot see it: render it only once mounted.
 */
export const onTestnet = typeof window !== "undefined" && /^\/testnet(\/|$)/i.test(window.location.pathname);
export const { chain, contractAddress, tokens } = onTestnet ? testnet : main;

/** The address of a page on the current network. */
export const pathTo = (page: string) => (onTestnet ? `/testnet${page === "/" ? "" : page}` : page);

export const networks = [
  { kind: localRpc ? "local" : "main", name: main.chain.name, home: "/", current: !onTestnet },
  { kind: "test", name: testnet.chain.name, home: "/testnet", current: onTestnet },
] as const;

/** A token missing from this site's settings is shown in its raw units, never as ETH. */
export const tokenOf = (address: Address): Token =>
  tokens.find((t) => t.address.toLowerCase() === address.toLowerCase()) ?? {
    symbol: address,
    name: address,
    address,
    decimals: 0,
    unknown: true,
  };

export const explorerTx = (hash: string) =>
  chain.blockExplorers ? `${chain.blockExplorers.default.url}/tx/${hash}` : undefined;
export const explorerAddress = (address: string) =>
  chain.blockExplorers ? `${chain.blockExplorers.default.url}/address/${address}` : undefined;
