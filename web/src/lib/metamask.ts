import { useSyncExternalStore } from "react";

let link: string | undefined;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

function setLink(value: string | undefined) {
  link = value;
  listeners.forEach((listener) => listener());
}

/** Each attempt has its own link, and an old one no longer works. */
export const forgetMetaMaskLink = () => setLink(undefined);

/** Opens the MetaMask app from a phone's own browser, to approve a connection or a payment. */
export function openMetaMask(deeplink: string) {
  // Browsers cannot tell whether an app is installed, and this kind of link does nothing without it. The same address
  // as a web link opens the app or, when it is missing, the phone's app store. It has to be tapped, so the page shows it.
  setLink(deeplink.replace("metamask://", "https://metamask.app.link/"));
  window.location.href = deeplink;
}

/** A link for people whose MetaMask did not open by itself. */
export const useMetaMaskLink = () => useSyncExternalStore(subscribe, () => link, () => undefined);
