import type { Page } from "@playwright/test";

/**
 * A stand-in for MetaMask. Foundry's local node signs for its own funded test accounts.
 * Set `declineNext` on the page's window to reject the next transaction.
 */
export async function installWallet(page: Page, account: string, { wrongNetwork = false } = {}) {
  await page.addInitScript(({ address, wrongNetwork }) => {
    let wrong = wrongNetwork && sessionStorage.getItem("test-switched") !== "on";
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
        if (method === "wallet_switchEthereumChain") {
          wrong = false;
          sessionStorage.setItem("test-switched", "on");
        }
        if (method.startsWith("wallet_")) return null;
        if (method === "eth_chainId" && wrong) return "0x1";
        if (method === "eth_sendTransaction") {
          if (wrong) throw new Error("sent on the wrong network");
          const page = window as { declineNext?: boolean };
          if (page.declineNext) {
            page.declineNext = false;
            throw Object.assign(new Error("User rejected the request."), { code: 4001 });
          }
        }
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
    Object.assign(window, { ethereum: provider });
    window.addEventListener("eip6963:requestProvider", announce);
    announce();
  }, { address: account, wrongNetwork });
}
