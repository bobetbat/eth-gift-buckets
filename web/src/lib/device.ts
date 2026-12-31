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

/** A link that opens the MetaMask app with a request, or the store when the app is missing. It needs a tap. */
export function appOrStore(deeplink: string) {
  const path = deeplink.replace("metamask://", "");
  if (onApple) return saysComputer ? STORE : `https://metamask.app.link/${path}`;
  // Browsers inside other apps do not know this kind of link.
  if (/; wv\)/.test(claimed)) return STORE;
  return `intent://${path}#Intent;scheme=metamask;package=io.metamask;S.browser_fallback_url=${encodeURIComponent(STORE)};end`;
}

/** MetaMask's library only opens its app when the browser says it is a phone, and has no setting for it. */
export function sayPhone() {
  if (!saysComputer) return;
  const system = onApple ? "(iPhone; CPU iPhone OS 17_0 like Mac OS X)" : "(Linux; Android 10; K)";
  const value = claimed.replace(/\([^)]*\)/, system);
  Object.defineProperty(navigator, "userAgent", { value, configurable: true });
}
