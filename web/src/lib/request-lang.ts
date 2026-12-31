import { cookies, headers } from "next/headers";
import { LANG_COOKIE, messages, pickLang } from "./i18n";

/** The language for this request, for the page's own markup, title and link preview. */
export async function requestLang() {
  return pickLang((await cookies()).get(LANG_COOKIE)?.value, (await headers()).get("accept-language"));
}

export const requestMessages = async () => messages[await requestLang()];
