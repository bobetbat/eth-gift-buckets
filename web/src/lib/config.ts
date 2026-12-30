import { type Address, type Chain, defineChain, isAddress, zeroAddress } from "viem";
import { mainnet, sepolia } from "viem/chains";

const local = defineChain({
  id: 31337,
  name: "Local test network",
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: { default: { http: ["http://127.0.0.1:8545"] } },
});

const chains: Record<string, Chain> = { "1": mainnet, "11155111": sepolia, "31337": local };

export const chain = chains[process.env.NEXT_PUBLIC_CHAIN_ID ?? "31337"] ?? local;
export const rpcUrl = process.env.NEXT_PUBLIC_RPC_URL || undefined;
export const deployBlock = BigInt(process.env.NEXT_PUBLIC_DEPLOY_BLOCK || "0");

const configured = process.env.NEXT_PUBLIC_CONTRACT_ADDRESS ?? "";
/** Zero until the app is configured; pages show a setup notice in that case. */
export const contractAddress: Address = isAddress(configured) ? configured : zeroAddress;
export const isConfigured = contractAddress !== zeroAddress;

export type Token = { symbol: string; name: string; address: Address; decimals: number };

export const ETH: Token = { symbol: "ETH", name: "Ether", address: zeroAddress, decimals: 18 };

const optional = (symbol: string, name: string, address: string | undefined): Token[] =>
  address && isAddress(address) ? [{ symbol, name, address, decimals: 6 }] : [];

/** Must match the token list the contract was deployed with. */
export const tokens: Token[] = [
  ETH,
  ...optional("USDC", "USD Coin", process.env.NEXT_PUBLIC_USDC_ADDRESS),
  ...optional("USDT", "Tether", process.env.NEXT_PUBLIC_USDT_ADDRESS),
];

export const tokenOf = (address: Address): Token | undefined =>
  tokens.find((t) => t.address.toLowerCase() === address.toLowerCase());

export const explorerTx = (hash: string) =>
  chain.blockExplorers ? `${chain.blockExplorers.default.url}/tx/${hash}` : undefined;
export const explorerAddress = (address: string) =>
  chain.blockExplorers ? `${chain.blockExplorers.default.url}/address/${address}` : undefined;
