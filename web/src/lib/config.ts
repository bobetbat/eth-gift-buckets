import { type Address, type Chain, defineChain, zeroAddress } from "viem";
import { mainnet, sepolia } from "viem/chains";

export type Token = { symbol: string; name: string; address: Address; decimals: number };
type Network = { chain: Chain; rpcUrl: string; contractAddress: Address; tokens: Token[] };

export const ETH: Token = { symbol: "ETH", name: "Ether", address: zeroAddress, decimals: 18 };
const usdc = (address: Address): Token => ({ symbol: "USDC", name: "USD Coin", address, decimals: 6 });
const usdt = (address: Address): Token => ({ symbol: "USDT", name: "Tether", address, decimals: 6 });

/** Each token list must match the one its contract was deployed with. */
const live: Network = {
  chain: mainnet,
  rpcUrl: "https://ethereum-rpc.publicnode.com",
  contractAddress: "0x1683d24D6b8062A7696226b6B735750B44020d90",
  tokens: [
    ETH,
    usdc("0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48"),
    usdt("0xdAC17F958D2ee523a2206206994597C13D831ec7"),
  ],
};
const testnet: Network = {
  chain: sepolia,
  rpcUrl: "https://ethereum-sepolia-rpc.publicnode.com",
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
      rpcUrl: localRpc,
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
export const { chain, rpcUrl, contractAddress, tokens } = onTestnet ? testnet : main;

/** The address of a page on the current network. */
export const pathTo = (page: string) => (onTestnet ? `/testnet${page === "/" ? "" : page}` : page);

export const networks = [
  { name: main.chain.name, note: localRpc ? "Only on this computer" : "Real money", home: "/", current: !onTestnet },
  { name: "Sepolia testnet", note: "For practice, worth nothing", home: "/testnet", current: onTestnet },
];

/** A token missing from this site's settings is shown in its raw units, never as ETH. */
export const tokenOf = (address: Address): Token =>
  tokens.find((t) => t.address.toLowerCase() === address.toLowerCase()) ?? {
    symbol: `units of ${address}`,
    name: "Unknown token",
    address,
    decimals: 0,
  };

export const explorerTx = (hash: string) =>
  chain.blockExplorers ? `${chain.blockExplorers.default.url}/tx/${hash}` : undefined;
export const explorerAddress = (address: string) =>
  chain.blockExplorers ? `${chain.blockExplorers.default.url}/address/${address}` : undefined;
