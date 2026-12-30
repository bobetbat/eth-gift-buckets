import type { Page } from "@playwright/test";

/** A stand-in for MetaMask. Foundry's local node signs for its own funded test accounts. */
export async function installWallet(page: Page, account: string) {
  await page.addInitScript((address) => {
    let connected = sessionStorage.getItem("test-wallet") === "on";
    const provider = {
      isMetaMask: true,
      on() {},
      removeListener() {},
      async request({ method, params }: { method: string; params?: unknown[] }) {
        if (method === "eth_requestAccounts") {
          connected = true;
          sessionStorage.setItem("test-wallet", "on");
          return [address];
        }
        if (method === "eth_accounts") return connected ? [address] : [];
        if (method.startsWith("wallet_")) return null;
        const response = await fetch("http://127.0.0.1:8555", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params: params ?? [] }),
        });
        const { result, error } = await response.json();
        if (error) throw Object.assign(new Error(error.message), error);
        return result;
      },
    };
    const info = { uuid: "7f0c2a52-1d1b-4f8e-9a53-000000000001", name: "MetaMask", icon: "data:image/svg+xml,", rdns: "io.metamask" };
    const announce = () =>
      window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail: Object.freeze({ info, provider }) }));
    window.addEventListener("eip6963:requestProvider", announce);
    announce();
  }, account);
}
