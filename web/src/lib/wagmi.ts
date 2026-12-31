import { createConfig } from "wagmi";
import { injected, metaMask } from "wagmi/connectors";
import { chain } from "./config";
import { dropUnfinishedRequest, openMetaMask } from "./metamask";
import { firstToAnswer } from "./rpc";

/**
 * Phone browsers have no wallet inside them. There, this connects to the MetaMask app through MetaMask's own relay, so
 * people approve in the app and carry on in their browser. Wallet apps with a browser of their own do not need it.
 */
const inPhoneBrowser =
  typeof window !== "undefined" &&
  /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) &&
  !/MetaMaskMobile/i.test(navigator.userAgent) &&
  !("ethereum" in window);

export const wagmiConfig = createConfig({
  chains: [chain],
  connectors: inPhoneBrowser
    ? [
        injected(),
        metaMask({
          dapp: { name: "Gift Buckets", url: window.location.origin, iconUrl: `${window.location.origin}/apple-icon` },
          mobile: { preferredOpenLink: openMetaMask },
        }),
      ]
    : [injected()],
  transports: { [chain.id]: firstToAnswer(chain.rpcUrls.default.http) },
  ssr: true,
});

/** Looks for an earlier connection only when there was one, so a first visit on a phone is not kept waiting. */
export function connectedBefore() {
  try {
    return typeof window !== "undefined" && localStorage.getItem("wagmi.recentConnectorId") !== null;
  } catch {
    return false; // storage can be switched off
  }
}

/** Settles before MetaMask's library starts. Decided once per page, because later the library may be in use. */
export const readyForApp =
  inPhoneBrowser && !connectedBefore() ? dropUnfinishedRequest().catch(() => {}) : Promise.resolve();

declare module "wagmi" {
  interface Register {
    config: typeof wagmiConfig;
  }
}
