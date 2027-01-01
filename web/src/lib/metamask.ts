import { useEffect, useSyncExternalStore } from "react";
import { UserRejectedRequestError } from "viem";
import { STORE, afterTap, appOrStore } from "./device";
import { AppError } from "./errors";

/**
 * Connecting to the MetaMask app from a phone's own browser takes a request, which MetaMask's library turns into a link.
 * Phones only open an app, or the store in its place, from a tap on the link itself. So the request is made before the
 * tap, and replaced while nobody uses it.
 */

/** MetaMask's limit for opening a request in the app. */
const LASTS = 60_000;
/** Replaced after this time, so whoever taps still has 40 seconds to unlock MetaMask. */
const FRESH_FOR = 20_000;
/** Phones leave the browser well within this time when something opens, and a finished connection arrives within it. */
const SETTLES_WITHIN = 2_500;
/** An answered request cannot be replaced. After this long back on the page, only a reload starts over. */
const GIVES_UP_AFTER = 10_000;

type Connecting = {
  /** Opens the app or the store. */
  link: string;
  /** Tapped, and waiting to see what comes of it. */
  busy: boolean;
  /** Tapped at least once without a connection yet. */
  tried: boolean;
  error?: unknown;
};
const start: Connecting = { link: STORE, busy: false, tried: false };

let view = start;
const listeners = new Set<() => void>();
function show(change: Partial<Connecting>) {
  view = { ...view, ...change };
  listeners.forEach((listener) => listener());
}

let request: { deeplink: string; madeAt: number; tapped: boolean } | undefined;
let wanted = false; // tapped before the link was ready
let replacing = false;
let shownAt = 0;
let settling: ReturnType<typeof setTimeout> | undefined;
let pausing: (() => void) | undefined;

const hidden = () => document.visibilityState === "hidden";
const usable = () => request && Date.now() - request.madeAt < LASTS;

/** Browsers never say whether an app is installed. All a page can see is whether it is still in front. */
function settle(left: boolean) {
  clearTimeout(settling);
  settling = setTimeout(() => {
    if (hidden()) return;
    show({ busy: false, ...(usable() && { link: appOrStore(request!.deeplink, !left) }) });
  }, SETTLES_WITHIN);
}

/** MetaMask's library has something to open: a request to connect, or the app itself to approve a payment. */
export function openMetaMask(deeplink: string) {
  if (!deeplink.includes("/mwp?p=")) {
    window.location.href = deeplink;
    return;
  }
  request = { deeplink, madeAt: Date.now(), tapped: wanted };
  show({ link: appOrStore(deeplink, false) });
  if (!wanted) return;
  wanted = false;
  window.location.href = afterTap(deeplink);
  settle(false);
}

/** The browser follows the link by itself. Without one that still works, this waits for the next. */
function onTap(event: { preventDefault(): void }) {
  show({ tried: true, error: undefined });
  if (view.link === STORE && request) return; // the app did not open, and this browser needs a separate link
  if (usable()) {
    request!.tapped = true;
    settle(false);
    return;
  }
  event.preventDefault();
  wanted = true;
  show({ busy: true });
  pausing?.();
  check();
}

function onVisibility() {
  clearTimeout(settling);
  if (hidden()) return;
  shownAt = Date.now();
  if (request?.tapped) {
    show({ busy: true });
    settle(true);
  }
  check();
}

type Library = {
  dappClient: { emit(event: string, payload: object): void };
  storage: { setTransportType(type: string): Promise<void> };
};
/** MetaMask's library keeps one instance per page, and offers no way to take a request back. */
const library = () =>
  (globalThis as { __METAMASK_CONNECT_MULTICHAIN_SINGLETON__?: Promise<Library> }).__METAMASK_CONNECT_MULTICHAIN_SINGLETON__;

/** Ends a request nobody has answered, by answering it with nothing. Answered ones are left alone. */
async function endRequest() {
  replacing = true;
  (await library())?.dappClient.emit("handshake_offer_received", { publicKeyB64: "", channelId: "" });
}

function check() {
  if (hidden() || !request) return;
  const now = Date.now();
  const age = now - request.madeAt;
  const back = now - shownAt;
  if (request.tapped ? age > LASTS && back > SETTLES_WITHIN : age > FRESH_FOR) void endRequest().catch(() => {});
  if (request.tapped && age > LASTS + GIVES_UP_AFTER && back > GIVES_UP_AFTER) window.location.reload();
}

let asking = false;
let pages = 0;

/** Keeps one request open, until someone connects or no page needs it. */
async function keepAsking(connect: () => Promise<unknown>) {
  if (asking) return;
  asking = true;
  let pause = 1_000;
  while (pages > 0) {
    replacing = false;
    try {
      await connect();
      // Ending a request also makes the library forget, on the next visit, that it has a connection.
      await (await library())?.storage.setTransportType("mwp").catch(() => {});
      request = undefined;
      clearTimeout(settling);
      show(start);
      break;
    } catch (e) {
      request = undefined;
      const declined = e instanceof UserRejectedRequestError;
      if (replacing && !declined) {
        pause = 1_000;
        continue;
      }
      show({ busy: false, ...(declined ? { error: e } : wanted && { error: new AppError("noAnswer") }) });
      wanted = false;
      await new Promise<void>((done) => {
        pausing = done;
        setTimeout(done, pause);
      });
      pausing = undefined;
      pause = Math.min(pause * 2, 30_000);
    }
  }
  asking = false;
}

/** The state of the connect button in a phone's own browser. */
export function useMetaMaskApp(connect: () => Promise<unknown>) {
  useEffect(() => {
    pages++;
    shownAt = Date.now();
    document.addEventListener("visibilitychange", onVisibility);
    const timer = setInterval(check, 1_000);
    void keepAsking(connect);
    return () => {
      pages--;
      document.removeEventListener("visibilitychange", onVisibility);
      clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per page
  }, []);

  const state = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    () => view,
    () => start,
  );
  return { ...state, onTap };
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
