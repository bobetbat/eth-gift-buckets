const inBrowser = typeof window !== "undefined";
const claimed = inBrowser ? navigator.userAgent : "";

/**
 * With "Desktop site" on, a phone's browser says it is a computer. iPads always do. Touch gives them away: a computer's
 * main pointer is precise, except on Windows and Chrome tablets, and those are larger than any phone.
 */
const saysComputer =
  inBrowser &&
  !/Android|iPhone|iPad|iPod/i.test(claimed) &&
  window.matchMedia("(pointer: coarse)").matches &&
  (!/Windows|CrOS/.test(claimed) || Math.min(screen.width, screen.height) < 600);

export const onPhone = saysComputer || /Android|iPhone|iPad|iPod/i.test(claimed);
const onApple = /iPhone|iPad|iPod|Macintosh/.test(claimed);

/** The store's own address. MetaMask's download link shows a web page instead when the browser says it is a computer. */
export const STORE = onApple
  ? "https://apps.apple.com/app/id1438144202"
  : "https://play.google.com/store/apps/details?id=io.metamask";

// Browsers inside other Android apps often know neither kind of link to an app.
const inAndroidApp = /; wv\)/.test(claimed);

/**
 * One link that opens the MetaMask app with a request, or the store when the app is missing. Phones want a tap on the
 * link itself. Where no single link does both, `missed` says that the app did not open, so the store is next.
 */
export function appOrStore(deeplink: string, missed: boolean) {
  const path = deeplink.replace("metamask://", "");
  // MetaMask's own link leads iPhones to the App Store. It has to be told to do so when the browser says it is a Mac.
  if (onApple) return `https://metamask.app.link/${path}${saysComputer ? `&%24desktop_url=${encodeURIComponent(STORE)}` : ""}`;
  if (inAndroidApp) return missed ? STORE : deeplink;
  // Android opens the Play Store app itself when the fallback is one of its pages.
  return `intent://${path}#Intent;scheme=metamask;package=io.metamask;S.browser_fallback_url=${encodeURIComponent(STORE)};end`;
}

/** For a link that was not ready when they tapped. Android still counts that tap for a few seconds, iPhones do not. */
export function afterTap(deeplink: string) {
  return !onApple && navigator.userActivation?.isActive ? appOrStore(deeplink, false) : deeplink;
}

/** MetaMask's library only opens its app when the browser says it is a phone, and has no setting for it. */
export function sayPhone() {
  if (!saysComputer) return;
  const system = onApple ? "(iPhone; CPU iPhone OS 17_0 like Mac OS X)" : "(Linux; Android 10; K)";
  const value = claimed.replace(/\([^)]*\)/, system);
  Object.defineProperty(navigator, "userAgent", { value, configurable: true });
}
