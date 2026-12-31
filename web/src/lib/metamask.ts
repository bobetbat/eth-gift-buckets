import { useSyncExternalStore } from "react";

/** Opens the MetaMask app or, when it is missing, the phone's app store. Browsers only follow it after a tap. */
export const APP_OR_STORE = "https://metamask.app.link/";
/** Phones leave the browser well within this time when the app is there. */
const OPENS_WITHIN = 2_500;
/** MetaMask's limit for answering a request to connect. */
const REQUEST_LASTS = 60_000;

type AppVisit = {
  link: string;
  /**
   * `missing`: the app was asked to open, and this page is still in front.
   * `back`: the person left this page, has returned, and nothing has happened yet.
   * `over`: the same, but the request can no longer be answered.
   */
  step: "opening" | "missing" | "back" | "over";
};
const none: AppVisit = { link: APP_OR_STORE, step: "opening" };

let visit = none;
let asked = 0;
let left = false;
let missed = false;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function update(next: AppVisit) {
  visit = next;
  listeners.forEach((listener) => listener());
}

/** Browsers never say whether an app is installed. All a page can see is whether it is still in front. */
function settle() {
  const remaining = asked + REQUEST_LASTS - Date.now();
  if (left) {
    update({ ...visit, step: remaining > 0 ? "back" : "over" });
  } else {
    missed = true;
    update({ link: remaining > 0 ? visit.link : APP_OR_STORE, step: "missing" });
  }
  if (remaining > 0) timer = setTimeout(settle, remaining);
}

function watch() {
  clearTimeout(timer);
  if (document.visibilityState === "hidden") {
    left = true;
    update({ ...visit, step: "opening" });
  } else {
    timer = setTimeout(settle, OPENS_WITHIN);
  }
}

/** Each attempt has its own link, and an old one no longer works. */
export function forgetMetaMaskLink() {
  clearTimeout(timer);
  if (typeof document !== "undefined") document.removeEventListener("visibilitychange", watch);
  left = missed = false;
  update(none);
}

/** Opens the MetaMask app from a phone's own browser, to approve a connection or a payment. */
export function openMetaMask(deeplink: string) {
  forgetMetaMaskLink();
  // The app's own address opens it without a tap, but does nothing when it is missing. The page shows the other one.
  update({ link: deeplink.replace("metamask://", APP_OR_STORE), step: "opening" });
  asked = Date.now();
  document.addEventListener("visibilitychange", watch);
  watch();
  window.location.href = deeplink;
}

/**
 * Phones often reload a page after a few minutes in another app. MetaMask's library then holds up the next request for
 * ten seconds, trying to resume one that can no longer succeed. Without a connection, all it has stored is left over.
 */
export async function dropUnfinishedRequest() {
  const databases = await indexedDB.databases();
  const names = databases.flatMap(({ name }) => (name?.startsWith("mmconnect") ? [name] : []));
  await Promise.all(
    names.map(
      (name) =>
        new Promise<void>((done) => {
          const open = indexedDB.open(name);
          open.onerror = () => done();
          open.onsuccess = () => {
            const db = open.result;
            const clear = db.transaction([...db.objectStoreNames], "readwrite");
            for (const store of db.objectStoreNames) clear.objectStore(store).clear();
            clear.oncomplete = clear.onabort = () => {
              db.close();
              done();
            };
          };
        }),
    ),
  );
}

/** Whether the app did not open at first, so the person was offered to install it. */
export const metaMaskMissed = () => missed;

export function useMetaMaskApp() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    () => visit,
    () => none,
  );
}
