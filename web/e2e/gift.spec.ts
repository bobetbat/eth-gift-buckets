import { type APIRequestContext, type Browser, type Page, expect, test } from "@playwright/test";
import { createPublicClient, encodeFunctionData, erc20Abi, http, parseAbi, parseEther } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { approveInApp } from "./metamask-app";
import { installWallet } from "./wallet";

const chain = createPublicClient({ transport: http("http://127.0.0.1:8555") });
// Foundry's public test accounts. The first one deployed the tokens and holds them all.
const holder = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266";
const creators = {
  phone: ["0x70997970C51812dc3A010C7d01b50e0d17dc79C8", "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC"],
  desktop: ["0x90F79bf6EB2c4f870365E785982E1f101E93b906", "0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65"],
} as Record<string, string[]>;

// Third contract the local script deploys, so its address never changes.
const gifts = "0x9fE46736679d2D9a65F0992F2272dE9f3c7fa6e0";
const rpc = (page: { request: APIRequestContext }, method: string, params: unknown[]) =>
  page.request.post("http://127.0.0.1:8555", { data: { jsonrpc: "2.0", id: 1, method, params } });

const newWallet = () => privateKeyToAccount(generatePrivateKey()).address;
const shot = (page: Page, name: string) =>
  page.screenshot({ path: `test-results/shots/${test.info().project.name}-${name}.png`, fullPage: true });

async function noSidewaysScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
}

async function createBucket(page: Page, account: string, gift: { token: string; count: string; amount: string }) {
  await installWallet(page, account);
  await page.goto("/");
  await shot(page, "1-welcome");
  await page.getByRole("button", { name: "Connect wallet" }).click();
  await page.getByRole("link", { name: "New bucket" }).click();
  await expect(page.getByLabel("Token")).toHaveValue("ETH"); // the default
  await page.getByLabel("Token").selectOption(gift.token);
  await page.getByLabel("Number of gifts").fill(gift.count);
  await page.getByLabel("Amount in each gift").fill(gift.amount);
  await noSidewaysScroll(page);
  await shot(page, `2-new-${gift.token}`);
  await page.getByRole("button", { name: "Continue" }).click();
  const password = (await page.getByTestId("password").textContent())!.trim();
  const create = page.getByRole("button", { name: "Create bucket" });
  await expect(create).toBeDisabled(); // must confirm the password is saved
  await page.getByLabel("I have saved the password").check();
  await noSidewaysScroll(page);
  await shot(page, "3-password");
  await create.click();
  await page.waitForURL(/\/buckets\/\d+$/);
  const link = (await page.getByTestId("gift-link").textContent())!.trim();
  return { password, link };
}

async function openGift(browser: Browser, link: string, account?: string, locale?: string) {
  const { viewport, userAgent, isMobile, hasTouch, deviceScaleFactor } = test.info().project.use;
  const context = await browser.newContext({
    viewport,
    userAgent,
    isMobile,
    hasTouch,
    deviceScaleFactor,
    locale,
  });
  const page = await context.newPage();
  if (account) await installWallet(page, account);
  await page.goto(link);
  return page;
}

async function claim(page: Page, password: string) {
  const connect = page.getByRole("button", { name: "Connect wallet" });
  const field = page.getByLabel("Gift password");
  await expect(connect.or(field)).toBeVisible();
  if (await connect.isVisible()) await connect.click();
  await field.fill(password);
  await page.getByRole("button", { name: "Claim gift" }).click();
}

test("ETH bucket: create, claim with empty wallets, limits, withdraw", async ({ page, browser }, info) => {
  const { password, link } = await createBucket(page, creators[info.project.name][0], {
    token: "ETH",
    count: "3",
    amount: "0.01",
  });

  const alice = newWallet();
  const gift = await openGift(browser, link, alice);
  await expect(gift.getByText("0.01 ETH")).toBeVisible();
  await expect(gift.getByLabel("Gift password")).toHaveCount(0); // connecting comes first
  await shot(gift, "4-connect");
  await gift.getByRole("button", { name: "Connect wallet" }).click();
  await expect(gift.getByText(`Connected: ${alice.slice(0, 6)}…${alice.slice(-4)}`)).toBeVisible();
  // Recipients see no creator pages, and no amount field.
  await expect(gift.locator('a[href="/"], a[href="/new"], a[href^="/buckets"]')).toHaveCount(0);
  await expect(gift.locator("input, select")).toHaveCount(1); // only the password
  await noSidewaysScroll(gift);
  await shot(gift, "4-gift");

  await claim(gift, "wrong words that do not match");
  await expect(gift.getByText("That password does not match this gift")).toBeVisible();
  await shot(gift, "5-wrong-password");

  // Typed the way a person might: capitals and spaces.
  await claim(gift, password.toUpperCase().replaceAll("-", " "));
  await expect(gift.getByRole("heading", { name: "0.01 ETH is yours" })).toBeVisible();
  await shot(gift, "6-claimed");
  await gift.emulateMedia({ colorScheme: "dark" });
  await shot(gift, "6-claimed-dark");
  await gift.emulateMedia({ colorScheme: "light" });
  expect(await chain.getBalance({ address: alice })).toBe(parseEther("0.01"));

  await gift.reload(); // the same wallet cannot claim again
  await expect(gift.getByRole("heading", { name: "You already claimed this gift" })).toBeVisible();
  await gift.getByRole("button", { name: "Use a different wallet" }).click();
  await expect(gift.getByRole("button", { name: "Connect wallet" })).toBeVisible();

  await expect(page.getByText("1 of 3 claimed")).toBeVisible();
  await expect(page.getByText(`${alice.slice(0, 6)}…${alice.slice(-4)}`)).toBeVisible();
  await noSidewaysScroll(page);
  await shot(page, "7-manage");
  await page.emulateMedia({ colorScheme: "dark" });
  await shot(page, "7-manage-dark");
  await page.emulateMedia({ colorScheme: "light" });

  const before = await chain.getBalance({ address: creators[info.project.name][0] as `0x${string}` });
  await page.getByRole("button", { name: "Close and withdraw" }).click();
  await page.getByRole("button", { name: "Withdraw 0.02 ETH" }).click();
  await expect(page.getByText(/· Withdrawn/)).toBeVisible();
  const gained = (await chain.getBalance({ address: creators[info.project.name][0] as `0x${string}` })) - before;
  expect(gained).toBeGreaterThan(parseEther("0.019"));

  // The unused claim fees come back too.
  const key = await claimKeyOf(link);
  const reserve = await chain.getBalance({ address: key });
  await shot(page, "7-return-fees");
  await page.getByRole("button", { name: "Return unused fees" }).click();
  await expect(page.getByRole("heading", { name: "Claim fees" })).toHaveCount(0);
  expect(await chain.getBalance({ address: key })).toBeLessThan(reserve / 10n);

  const late = await openGift(browser, link, newWallet());
  await expect(late.getByRole("heading", { name: "This gift is closed" })).toBeVisible();
  await page.getByRole("link", { name: "← My buckets" }).click();
  await expect(page.getByRole("link", { name: /3 × 0.01 ETH/ })).toBeVisible();
  await shot(page, "8-list");
});

test("USDT bucket: approve and create, claim until empty", async ({ page, browser, request }, info) => {
  const creator = creators[info.project.name][1] as `0x${string}`;
  const tokens = await tokenAddresses();
  // Give the creator exactly what the bucket needs.
  await request.post("http://127.0.0.1:8555", {
    data: { jsonrpc: "2.0", id: 1, method: "eth_sendTransaction", params: [{ from: holder, to: tokens.usdt, data: transferData(creator, 40_000_000n) }] },
  });
  // An approval left over from before. USDT refuses a new one until it is cleared.
  await rpc(page, "eth_sendTransaction", [{ from: creator, to: tokens.usdt, data: encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [gifts, 1n] }) }]);
  const { password, link } = await createBucket(page, creator, { token: "USDT", count: "2", amount: "20" });
  const usdt = (who: `0x${string}`) =>
    chain.readContract({ address: tokens.usdt, abi: erc20Abi, functionName: "balanceOf", args: [who] });
  expect(await usdt(creator)).toBe(0n);

  for (const wallet of [newWallet(), newWallet()]) {
    const gift = await openGift(browser, link, wallet);
    await claim(gift, password);
    await expect(gift.getByRole("heading", { name: "20 USDT is yours" })).toBeVisible();
    expect(await usdt(wallet)).toBe(20_000_000n);
  }
  const late = await openGift(browser, link, newWallet());
  await expect(late.getByRole("heading", { name: "All the gifts are gone" })).toBeVisible();

  // Another wallet gets no management controls for this bucket.
  const stranger = await openGift(browser, link.replace("/gift/", "/buckets/"), holder);
  await stranger.getByRole("button", { name: "Connect wallet" }).click();
  await expect(stranger.getByRole("heading", { name: "This bucket is not in your list" })).toBeVisible();
  await expect(stranger.getByRole("button", { name: "Close and withdraw" })).toHaveCount(0);
});

test("without a wallet in the browser, a phone gets one button to the MetaMask app or the store, and a computer explains how to get one", async ({ page, browser }, info) => {
  const { link } = await createBucket(page, holder, { token: "ETH", count: "30", amount: "0.001" });
  const gift = await openGift(browser, link);
  const phone = info.project.name === "phone";
  const connect = gift.getByRole("link", { name: "Connect wallet" });
  const buttons = gift.locator("main :is(a, button):not([role=group] *)"); // besides the language
  if (phone) {
    await expect(gift.getByRole("heading", { name: "Connect your wallet" })).toBeVisible();
    await expect(connect).toBeVisible();
    await expect(buttons).toHaveCount(1);
  } else {
    await expect(gift.getByRole("heading", { name: "First, get a wallet" })).toBeVisible();
    await expect(connect).toHaveCount(0);
  }
  await noSidewaysScroll(gift);
  await shot(gift, "9-no-wallet");

  if (phone) {
    await gift.clock.install();
    await gift.reload();
    // The button itself opens the app with a request, or the store when the app is missing.
    const request = /^intent:\/\/connect\/mwp\?p=.+#Intent;scheme=metamask;package=io\.metamask;S\.browser_fallback_url=https%3A%2F%2Fplay\.google\.com%2F.+;end$/;
    const href = () => connect.getAttribute("href");
    await expect(connect).toHaveAttribute("href", request);
    const first = (await href())!;

    // Requests only last a minute, so an unused one is replaced, without the button changing.
    await expect(async () => {
      await gift.clock.fastForward(21_000);
      expect(await href()).not.toBe(first);
    }).toPass({ intervals: [2_000] });
    await expect(connect).toHaveAttribute("href", request);
    await expect(buttons).toHaveCount(1);

    // There is no such app here, so the page stays in front.
    const second = (await href())!;
    await connect.click();
    await expect(gift.getByText("Approve the connection in MetaMask")).toBeVisible();
    await expect(connect).toHaveAttribute("href", second);
    await expect(buttons).toHaveCount(1);
    await noSidewaysScroll(gift);
    await shot(gift, "9-after-tap");

    // Going to the app or the store and coming back, while the request is still open.
    const front = (state: string) =>
      gift.evaluate((value) => {
        Object.defineProperty(document, "visibilityState", { value, configurable: true });
        document.dispatchEvent(new Event("visibilitychange"));
      }, state);
    await front("hidden");
    await front("visible");
    await expect(gift.getByRole("button", { name: "Waiting for MetaMask" })).toBeVisible();
    await shot(gift, "9-waiting-for-app");
    await expect(connect).toHaveAttribute("href", second);

    // Installing the app and creating a wallet takes longer than a request lasts. The same button then has a new one.
    await front("hidden");
    await gift.clock.fastForward(300_000);
    await front("visible");
    await expect(connect).toHaveAttribute("href", request);
    await expect.poll(href).not.toBe(second);
    await expect(gift.getByText("MetaMask did not answer")).toHaveCount(0);
    await expect(buttons).toHaveCount(1);
  }

  // Creators get the same button.
  for (const path of ["/", "/new", "/testnet/new"]) {
    await gift.goto(path);
    if (phone) await expect(connect).toBeVisible();
    else await expect(gift.getByText("No wallet found in this browser.")).toBeVisible();
    await noSidewaysScroll(gift);
  }
  await shot(gift, "14-creator-no-wallet");
});

test("a phone connects to the MetaMask app, claims, and stays connected", async ({ page, browser }, info) => {
  test.skip(info.project.name !== "phone", "computers do not use the app");
  const { link, password } = await createBucket(page, holder, { token: "ETH", count: "2", amount: "0.001" });
  const gift = await openGift(browser, link);
  const connect = gift.getByRole("link", { name: "Connect wallet" });
  await expect(connect).toHaveAttribute("href", /^intent:/);
  const first = await connect.getAttribute("href");
  await expect(connect).not.toHaveAttribute("href", first!, { timeout: 35_000 }); // replaced after 20 seconds

  const wallet = newWallet();
  const used = (await connect.getAttribute("href"))!;
  await connect.click();
  const close = await approveInApp(used, wallet);
  await expect(gift.getByLabel("Gift password")).toBeVisible();
  await gift.reload(); // phones do this by themselves after a while in another app
  await expect(gift.getByLabel("Gift password")).toBeVisible();
  await claim(gift, password);
  await expect.poll(() => chain.getBalance({ address: wallet })).toBe(parseEther("0.001"));
  await close();
});

test("when the fee reserve is empty, the creator can top it up or a funded wallet can pay", async ({ page, browser, request }, info) => {
  const payer = info.project.name === "phone" ? "0x9965507D1a55bcC2695C58ba16FB37d819B0A4dc" : "0x976EA74026E726554dB657fA54763abd0C3a0aa9";
  const { password, link } = await createBucket(page, holder, { token: "ETH", count: "2", amount: "0.5" });
  const key = await claimKeyOf(link);
  expect(await chain.getBalance({ address: key })).toBeGreaterThan(0n);
  await request.post("http://127.0.0.1:8555", { data: { jsonrpc: "2.0", id: 1, method: "anvil_setBalance", params: [key, "0x0"] } });

  const gift = await openGift(browser, link, payer);
  await claim(gift, password);
  const again = await openGift(browser, link, payer); // the same person, still looking at the same offer elsewhere
  await claim(again, password);
  const payLate = again.getByRole("button", { name: "Pay the fee and claim" });
  await expect(payLate).toBeVisible();
  await gift.getByRole("button", { name: "Pay the fee and claim" }).click();
  await expect(gift.getByRole("heading", { name: "0.5 ETH is yours" })).toBeVisible();

  let asked = 0;
  again.on("request", (r) => void (r.postData()?.includes("eth_sendTransaction") && asked++));
  await payLate.click(); // the gift has arrived by now, so there is nothing to pay
  await expect(again.getByRole("heading", { name: "0.5 ETH is yours" })).toBeVisible();
  expect(asked).toBe(0);

  await page.reload();
  const connect = page.getByRole("button", { name: "Connect wallet" });
  const add = page.getByRole("button", { name: /^Add .* ETH$/ });
  await expect(connect.or(add)).toBeVisible();
  if (await connect.isVisible()) await connect.click();
  await shot(page, "10-low-fees");
  await add.click();
  await expect(page.getByText("This may not cover the gifts that are left.")).toHaveCount(0);
  const next = await openGift(browser, link, newWallet());
  await claim(next, password);
  await expect(next.getByRole("heading", { name: "0.5 ETH is yours" })).toBeVisible();
});

test("people claiming at the same moment all get their gift", async ({ page, browser }, info) => {
  const { password, link } = await createBucket(page, creators[info.project.name][0], { token: "ETH", count: "3", amount: "0.001" });
  const wallets = [newWallet(), newWallet(), newWallet()];
  const gifts = await Promise.all(wallets.map((w) => openGift(browser, link, w)));
  await Promise.all(gifts.map((g) => claim(g, password)));
  await Promise.all(gifts.map((g) => expect(g.getByRole("heading", { name: "0.001 ETH is yours" })).toBeVisible({ timeout: 45_000 })));
  for (const address of wallets) expect(await chain.getBalance({ address })).toBe(parseEther("0.001"));
});

test("a payment that cannot be confirmed is never offered twice", async ({ page }, info) => {
  const creator = info.project.name === "phone" ? "0x14dC79964da2C08b23698B3D3cc7Ca32193d9955" : "0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f";
  const count = async () =>
    (await chain.readContract({ address: gifts, abi: parseAbi(["function bucketIdsOf(address) view returns (uint256[])"]), functionName: "bucketIdsOf", args: [creator] })).length;
  const before = await count();
  let offline = false;
  let paid = 0;
  await page.route("http://127.0.0.1:8555/", async (route) => {
    const body = route.request().postData() ?? "";
    if (body.includes("eth_sendTransaction")) {
      paid++;
      await route.continue();
      offline = true; // the payment arrives, but nothing that would confirm it can be read
    } else if (offline && /eth_getTransactionReceipt|eth_call/.test(body)) await route.fulfill({ status: 429, body: "rate limited" });
    else await route.continue();
  });

  await installWallet(page, creator, { wrongNetwork: true }); // the app has to switch the network first
  await page.goto("/new");
  await page.getByRole("button", { name: "Connect wallet" }).click();
  await page.getByLabel("Number of gifts").fill("2");
  await page.getByLabel("Amount in each gift").fill("0.01");
  await page.getByRole("button", { name: "Continue" }).click();
  const password = (await page.getByTestId("password").textContent())!.trim();
  await page.getByLabel("I have saved the password").check();

  await page.evaluate(() => Object.assign(window, { declineNext: true }));
  await page.getByRole("button", { name: "Create bucket" }).click();
  await expect(page.getByText("You declined the request in your wallet.")).toBeVisible();
  expect(paid).toBe(0);

  // A second tab that already has a bucket ready to pay for.
  const early = await page.context().newPage();
  await installWallet(early, creator);
  early.on("request", (r) => void (r.postData()?.includes("eth_sendTransaction") && paid++));
  await early.goto("/new");
  await early.getByRole("button", { name: "Connect wallet" }).or(early.getByLabel("Number of gifts")).click();
  await early.getByLabel("Amount in each gift").fill("0.02");
  await early.getByRole("button", { name: "Continue" }).click();
  const unused = (await early.getByTestId("password").textContent())!.trim();
  await early.getByLabel("I have saved the password").check();

  await page.getByRole("button", { name: "Create bucket" }).click();
  const checking = page.getByRole("heading", { name: "We are still checking your payment" });
  await expect(checking).toBeVisible();
  await expect(page.getByText(password, { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Create bucket" })).toHaveCount(0);
  await noSidewaysScroll(page);
  await shot(page, "11-checking-payment");

  await early.getByRole("button", { name: "Create bucket" }).click();
  await expect(early.getByRole("heading", { name: "We are still checking your payment" })).toBeVisible();
  await expect(early.getByText(unused, { exact: true })).toHaveCount(0); // it opens nothing
  await expect(early.getByText("Keep the password you saved")).toBeVisible();
  await early.close();

  // Another wallet paying in the same browser must not disturb this payment.
  const neighbour = await page.context().newPage();
  await createBucket(neighbour, "0xa0Ee7A142d267C1f36714E4a8F75612F20a79720", { token: "ETH", count: "1", amount: "0.01" });
  await neighbour.close();

  await page.reload(); // still remembered, with its own password
  await expect(checking).toBeVisible();
  await expect(page.getByText(password, { exact: true })).toBeVisible();

  const other = await page.context().newPage(); // a new tab knows about it too, but not the password
  await installWallet(other, creator);
  await other.route("http://127.0.0.1:8555/", (route) =>
    /eth_call/.test(route.request().postData() ?? "") ? route.fulfill({ status: 429, body: "" }) : route.continue(),
  );
  await other.goto("/new");
  await expect(other.getByRole("button", { name: "Connect wallet" }).or(other.getByText("Keep the password you saved"))).toBeVisible();
  if (await other.getByRole("button", { name: "Connect wallet" }).isVisible())
    await other.getByRole("button", { name: "Connect wallet" }).click();
  await expect(other.getByText("Keep the password you saved")).toBeVisible();
  await expect(other.getByLabel("Amount in each gift")).toHaveCount(0);
  await other.close();

  offline = false;
  await page.getByRole("button", { name: "Check again" }).click();
  await page.waitForURL(/\/buckets\/\d+$/);
  await expect(page.getByText(password, { exact: true })).toBeVisible();
  expect(paid).toBe(1);
  expect(await count()).toBe(before + 1);
});

test("switching wallets halfway never pays from the wrong one", async ({ page }, info) => {
  const other = creators[info.project.name][1];
  const abi = parseAbi([
    "struct Bucket { address creator; uint96 amountPerGift; address token; uint32 giftCount; uint32 claimedCount; bool closed; address claimKey; bytes32 salt; }",
    "function getBucket(uint256) view returns (Bucket)",
  ]);
  /** Approves the tokens as the first wallet. The person then picks other accounts before the payment. */
  const create = async (pickAfterNext: string[]) => {
    await page.goto("/new");
    const connect = page.getByRole("button", { name: "Connect wallet" });
    const token = page.getByLabel("Token");
    await expect(connect.or(token)).toBeVisible();
    if (await connect.isVisible()) await connect.click();
    await token.selectOption("USDC");
    await page.getByLabel("Number of gifts").fill("2");
    await page.getByLabel("Amount in each gift").fill("1.25");
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByLabel("I have saved the password").check();
    await page.evaluate((next) => Object.assign(window, { pickAfterNext: next }), pickAfterNext);
    await page.getByRole("button", { name: "Create bucket" }).click();
  };
  await installWallet(page, holder);

  await create([other, holder]);
  await page.waitForURL(/\/buckets\/\d+$/);
  const id = BigInt(page.url().split("/").pop()!);
  const bucket = await chain.readContract({ address: gifts, abi, functionName: "getBucket", args: [id] });
  expect(bucket.creator).toBe(holder);

  await create([other]); // the first wallet is no longer connected at all
  await expect(page.getByText("Your wallet changed to a different account")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Save the gift password" })).toBeVisible(); // nothing to wait for
});

test("a Russian phone gets the gift in Russian, and the switch keeps what was typed", async ({ page, browser }, info) => {
  const { password, link } = await createBucket(page, creators[info.project.name][1], { token: "ETH", count: "3", amount: "0.01" });
  const nobody = await openGift(browser, link, undefined, "ru-RU"); // no wallet yet
  await expect(nobody.getByRole("heading", { name: "Вам подарок" })).toBeVisible();
  await noSidewaysScroll(nobody);
  await shot(nobody, "20-ru-no-wallet");
  if (info.project.name === "phone") {
    const connect = nobody.getByRole("link", { name: "Подключить кошелёк" });
    await expect(connect).toHaveAttribute("href", /^intent:/);
    await connect.click();
    await expect(nobody.getByText("Подтвердите подключение в MetaMask")).toBeVisible();
    await noSidewaysScroll(nobody);
    await shot(nobody, "20-ru-after-tap");
  }

  const wallet = newWallet();
  const gift = await openGift(browser, link, wallet, "ru-RU");
  await expect(gift.locator("html")).toHaveAttribute("lang", "ru");
  await expect(gift).toHaveTitle("Вам подарок");
  await expect(gift.getByText("0,01 ETH")).toBeVisible();
  await gift.getByRole("button", { name: "Подключить кошелёк" }).click();
  const field = gift.getByLabel("Пароль от подарка");
  await field.fill("wrong words that do not match");
  await gift.getByRole("button", { name: "Получить подарок" }).click();
  await expect(gift.getByText("Пароль не подходит к этому подарку")).toBeVisible();
  await noSidewaysScroll(gift);
  await shot(gift, "21-ru-wrong-password");

  await gift.getByRole("button", { name: "EN English" }).click(); // everything changes in place, the error included
  await expect(gift.getByText("That password does not match this gift")).toBeVisible();
  await expect(gift.getByLabel("Gift password")).toHaveValue("wrong words that do not match");
  await expect(gift.locator("html")).toHaveAttribute("lang", "en");
  await expect(gift).toHaveTitle("You have a gift");
  await gift.reload(); // the choice is remembered over the phone's own language
  await expect(gift.getByLabel("Gift password")).toBeVisible();
  await expect(gift).toHaveTitle("You have a gift");

  await gift.getByRole("button", { name: "RU Русский" }).click();
  await field.fill(password);
  await gift.getByRole("button", { name: "Получить подарок" }).click();
  await expect(gift.getByRole("heading", { name: "Вы получили 0,01 ETH" })).toBeVisible();
  await noSidewaysScroll(gift);
  await shot(gift, "22-ru-claimed");
  expect(await chain.getBalance({ address: wallet as `0x${string}` })).toBe(parseEther("0.01"));
});

test("a creator can do everything in Russian", async ({ page }, info) => {
  const phone = info.project.name === "phone";
  await installWallet(page, holder);
  await page.goto("/");
  await page.getByLabel("Menu").click();
  await page.getByRole("button", { name: "Русский" }).click();
  await noSidewaysScroll(page);
  await shot(page, "23-ru-menu");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { name: "Дарите крипту тем, кто никогда ей не пользовался" })).toBeVisible();
  await noSidewaysScroll(page);
  await shot(page, "24-ru-welcome");
  await page.getByRole("button", { name: "Подключить кошелёк" }).click();
  await page.getByRole("link", { name: "Новый набор" }).click();
  await expect(page).toHaveTitle("Новый набор | Gift Buckets");
  await page.getByLabel("Токен").selectOption("USDC");
  await page.getByLabel("Количество подарков").fill("0");
  await page.getByLabel("Сумма в каждом подарке").fill("1.1234567");
  await expect(page.getByText("Введите число от 1 до 1000.")).toBeVisible();
  await noSidewaysScroll(page);
  await shot(page, "25-ru-form-errors");
  await page.getByLabel("Количество подарков").fill("22");
  await page.getByLabel("Сумма в каждом подарке").fill("1,5"); // the way Russian keyboards type it
  await expect(page.getByText("22 подарка по 1,5 USDC, один на кошелёк").filter({ visible: true })).toBeVisible();
  await noSidewaysScroll(page);
  await shot(page, "26-ru-new");
  await page.getByRole("button", { name: "Продолжить" }).click();

  const password = (await page.getByTestId("password").textContent())!;
  await page.getByLabel("Меню").click();
  await page.getByRole("button", { name: "English" }).click(); // switching before paying keeps the same password
  await expect(page.getByRole("heading", { name: "Save the gift password" })).toBeVisible();
  await expect(page.getByTestId("password")).toHaveText(password);
  await page.getByRole("button", { name: "Русский" }).click();
  await page.keyboard.press("Escape");
  await page.getByLabel("Я сохранил(а) пароль").check();
  await noSidewaysScroll(page);
  await shot(page, "27-ru-password");
  await page.getByRole("button", { name: "Создать набор" }).click();
  await page.waitForURL(/\/buckets\/\d+$/);
  await expect(page.getByText("Получено 0 из 22")).toBeVisible();
  await expect(page.getByText(password)).toBeVisible();
  await noSidewaysScroll(page);
  await shot(page, "28-ru-manage");
  await page.getByRole("button", { name: "Закрыть и вернуть остаток" }).click();
  await noSidewaysScroll(page);
  await page.getByRole("button", { name: "Вернуть 33 USDC" }).click();
  await expect(page.getByText(/Закрыт, остаток возвращён/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Вернуть остаток комиссий" })).toBeVisible();
  await noSidewaysScroll(page);
  await shot(page, "29-ru-closed");
  await page.getByRole("link", { name: "← Мои наборы" }).click();
  await expect(page.getByRole("heading", { name: "Мои наборы" })).toBeVisible();
  await noSidewaysScroll(page);
  await shot(page, "30-ru-list");
  if (phone) {
    await page.setViewportSize({ width: 320, height: 640 }); // the smallest phones still in use
    for (const path of ["/", "/new", "/testnet"]) {
      await page.goto(path);
      await expect(page.getByLabel("Меню")).toBeVisible();
      await noSidewaysScroll(page);
    }
  }
});

test("a lost connection never looks like a wrong link, and the gift comes back by itself", async ({ page, browser }) => {
  const { link } = await createBucket(page, holder, { token: "ETH", count: "1", amount: "0.001" });
  // Only the page's own reads fail: a real wallet has its own connection.
  const refuse = (target: Page) =>
    target.route("http://127.0.0.1:8555/", (route) =>
      /eth_call/.test(route.request().postData() ?? "") ? route.fulfill({ status: 429, body: "" }) : route.continue(),
    );
  const failedRead = (target: Page) => target.waitForResponse((r) => r.status() === 429, { timeout: 15_000 });

  const gift = await openGift(browser, link);
  await expect(gift.getByText("0.001 ETH")).toBeVisible();
  await refuse(gift);
  await failedRead(gift);
  await gift.waitForTimeout(3_000); // long enough for the page to give up on this read
  await expect(gift.getByText("0.001 ETH")).toBeVisible(); // what has loaded stays

  await gift.reload();
  await expect(gift.getByRole("heading", { name: "Your gift could not be loaded" })).toBeVisible();
  await noSidewaysScroll(gift);
  await shot(gift, "31-no-connection");
  await gift.unroute("http://127.0.0.1:8555/");
  await expect(gift.getByText("0.001 ETH")).toBeVisible(); // nobody pressed anything

  await gift.goto("/gift/99999");
  await expect(gift.getByRole("heading", { name: "We could not find this gift" })).toBeVisible();
  await expect(gift.getByRole("button", { name: "Try again" })).toHaveCount(0);

  await refuse(page);
  await failedRead(page);
  await page.waitForTimeout(3_000);
  await expect(page.getByRole("button", { name: "Close and withdraw" })).toBeVisible();
  await page.reload();
  await expect(page.getByText("Your buckets could not be loaded.")).toBeVisible();
  await expect(page.getByText("This bucket is not in your list")).toHaveCount(0);
  await page.unroute("http://127.0.0.1:8555/");
  await expect(page.getByRole("button", { name: "Close and withdraw" })).toBeVisible();
});

test("the corner menu switches between networks and never mixes them", async ({ page, browser }) => {
  const sepolia: string[] = [];
  const asked: string[] = [];
  const local: string[] = [];
  const track = async (target: Page) => {
    await target.route(/^https:\/\/[^/]*sepolia/, async (route) => {
      sepolia.push(route.request().postData() ?? "");
      asked.push(new URL(route.request().url()).host);
      await route.fulfill({ status: 503, body: "" });
    });
    target.on("request", (r) => r.url().startsWith("http://127.0.0.1:8555") && local.push(r.postData() ?? ""));
  };
  await track(page);
  await installWallet(page, holder);
  await page.goto("/");
  await page.getByRole("button", { name: "Connect wallet" }).click();
  await expect(page.getByRole("heading", { name: "My buckets" })).toBeVisible();
  await expect(page.getByText("Test network. Nothing here has real value.")).toHaveCount(0);
  await page.getByLabel("Menu").click();
  await expect(page.getByRole("link", { name: /Local test network/ })).toHaveAttribute("aria-current", "true");
  await noSidewaysScroll(page);
  await shot(page, "12-menu");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("link", { name: /Sepolia testnet/ })).toBeHidden();

  await page.getByLabel("Menu").click();
  local.length = 0;
  await page.getByRole("link", { name: /Sepolia testnet/ }).click();
  await page.waitForURL(/\/testnet$/);
  await expect(page.getByText("Test network. Nothing here has real value.")).toBeVisible();
  await expect(page.getByText("Your buckets could not be loaded.")).toBeVisible();
  expect(sepolia.join().toLowerCase()).toContain("556b7091e8f74544bdebed02bf3f153854934ba8");
  expect(new Set(asked).size).toBeGreaterThan(3); // when a server refuses, the others are asked
  expect(local.join().toLowerCase()).not.toContain("eth_call");
  await shot(page, "13-testnet");

  await page.goto("/testnet/new");
  await expect(page.getByLabel("Token").locator("option")).toHaveText([/^ETH/, /^USDC/]);
  await expect(page.getByRole("link", { name: "Gift Buckets, my buckets" })).toHaveAttribute("href", "/testnet");
  await page.getByLabel("Menu").click();
  await page.getByRole("link", { name: /Local test network/ }).click();
  await page.waitForURL(/3210\/$/);
  await expect(page.getByText("Test network. Nothing here has real value.")).toHaveCount(0);

  const gift = await (await browser.newContext()).newPage();
  await track(gift);
  await gift.goto("/testnet/gift/1");
  await expect(gift.getByText("Test network. Nothing here has real value.")).toBeVisible();
  await expect(gift.getByLabel("Menu")).toHaveCount(0); // recipients see no creator controls
  await gift.goto("/Testnet/gift/1"); // spelling must not turn it into mainnet
  await expect(gift.getByText("Test network. Nothing here has real value.")).toBeVisible();
});

test("a phone with Desktop site on still gets the phone page, one button and the store", async ({ browser }, info) => {
  test.skip(info.project.name !== "phone", "only phones have this setting");
  // The browser then says it is a computer, and lays the page out 980 wide before shrinking it to fit.
  const chrome = "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.0.0 Safari/537.36";
  const context = (system: string) =>
    browser.newContext({
      userAgent: `Mozilla/5.0 (${system}) ${chrome}`,
      viewport: { width: 980, height: 1855 },
      screen: { width: 412, height: 915 },
      isMobile: true,
      hasTouch: true,
    });

  const creator = await (await context("X11; Linux x86_64")).newPage();
  const { link } = await createBucket(creator, holder, { token: "ETH", count: "12", amount: "0.001" });
  await noSidewaysScroll(creator);
  await shot(creator, "32-desktop-site-manage");
  await creator.getByRole("link", { name: "← My buckets" }).click();
  await expect(creator.getByRole("link", { name: /12 × 0.001 ETH/ }).first()).toBeVisible();
  await noSidewaysScroll(creator);
  await shot(creator, "33-desktop-site-list");
  await creator.goto("/new");
  await expect(creator.getByLabel("Amount in each gift")).toBeVisible();
  await noSidewaysScroll(creator);
  await shot(creator, "34-desktop-site-new");

  for (const [system, store] of [
    ["X11; Linux x86_64", /^intent:.+play\.google\.com.+id%3Dio\.metamask;end$/],
    ["Macintosh; Intel Mac OS X 10_15_7", /^https:\/\/metamask\.app\.link\/connect\/mwp\?p=.+apps\.apple\.com.+id1438144202$/],
  ] as const) {
    const gift = await (await context(system)).newPage();
    await gift.goto(link);
    await expect(gift.getByText("0.001 ETH")).toBeVisible();
    const card = await gift.locator("section").first().boundingBox();
    expect(card!.width).toBeGreaterThan(850); // of 980
    expect(await gift.evaluate(() => parseFloat(getComputedStyle(document.body).fontSize))).toBe(40);
    await expect(gift.getByRole("link", { name: "Connect wallet" })).toHaveAttribute("href", store);
    await expect(gift.locator("main :is(a, button):not([role=group] *)")).toHaveCount(1);
    await noSidewaysScroll(gift);
    await shot(gift, `35-desktop-site-gift-${system.slice(0, 3)}`);
    await gift.setViewportSize({ width: 980, height: 440 }); // turned sideways, where the page is a normal size
    expect(await gift.evaluate(() => parseFloat(getComputedStyle(document.body).fontSize))).toBe(16);
  }
});

async function claimKeyOf(link: string) {
  const abi = parseAbi([
    "struct Bucket { address creator; uint96 amountPerGift; address token; uint32 giftCount; uint32 claimedCount; bool closed; address claimKey; bytes32 salt; }",
    "function getBucket(uint256) view returns (Bucket)",
  ]);
  return (await chain.readContract({ address: gifts, abi, functionName: "getBucket", args: [BigInt(link.split("/").pop()!)] })).claimKey;
}

async function tokenAddresses() {
  // Deployed first and second by the local script, so their addresses never change.
  return {
    usdc: "0x5FbDB2315678afecb367f032d93F642f64180aa3",
    usdt: "0xe7f1725E7734CE288F8367e1Bb143E90bb3F0512",
  } as const;
}
function transferData(to: string, amount: bigint) {
  return `0xa9059cbb${to.slice(2).toLowerCase().padStart(64, "0")}${amount.toString(16).padStart(64, "0")}`;
}
