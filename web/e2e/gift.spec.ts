import { type Browser, type Page, expect, test } from "@playwright/test";
import { createPublicClient, erc20Abi, http, parseAbi, parseEther } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { installWallet } from "./wallet";

const chain = createPublicClient({ transport: http("http://127.0.0.1:8555") });
// Foundry's public test accounts. The first one deployed the tokens and holds them all.
const holder = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266";
const creators = {
  phone: ["0x70997970C51812dc3A010C7d01b50e0d17dc79C8", "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC"],
  desktop: ["0x90F79bf6EB2c4f870365E785982E1f101E93b906", "0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65"],
} as Record<string, string[]>;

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

async function openGift(browser: Browser, link: string, account?: string) {
  const { viewport, userAgent, isMobile, hasTouch, deviceScaleFactor } = test.info().project.use;
  const context = await browser.newContext({
    viewport,
    userAgent,
    isMobile,
    hasTouch,
    deviceScaleFactor,
  });
  const page = await context.newPage();
  if (account) await installWallet(page, account);
  await page.goto(link);
  return page;
}

async function claim(page: Page, password: string) {
  await page.getByLabel("Gift password").fill(password);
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

test("without a wallet, the gift page explains how to get one", async ({ page, browser }, info) => {
  const { link } = await createBucket(page, holder, { token: "ETH", count: "30", amount: "0.001" });
  const gift = await openGift(browser, link);
  await expect(gift.getByRole("heading", { name: "First, get a wallet" })).toBeVisible();
  const open = gift.getByRole("link", { name: "Open in MetaMask" });
  if (info.project.name === "phone")
    await expect(open).toHaveAttribute("href", /^https:\/\/link\.metamask\.io\/dapp\/localhost:3210\/gift\/\d+$/);
  else await expect(open).toHaveCount(0);
  await noSidewaysScroll(gift);
  await shot(gift, "9-no-wallet");
});

test("when the fee reserve is empty, the creator can top it up or a funded wallet can pay", async ({ page, browser, request }, info) => {
  const payer = info.project.name === "phone" ? "0x9965507D1a55bcC2695C58ba16FB37d819B0A4dc" : "0x976EA74026E726554dB657fA54763abd0C3a0aa9";
  const { password, link } = await createBucket(page, holder, { token: "ETH", count: "2", amount: "0.5" });
  const key = await claimKeyOf(link);
  expect(await chain.getBalance({ address: key })).toBeGreaterThan(0n);
  await request.post("http://127.0.0.1:8555", { data: { jsonrpc: "2.0", id: 1, method: "anvil_setBalance", params: [key, "0x0"] } });

  const gift = await openGift(browser, link, payer);
  await claim(gift, password);
  await gift.getByRole("button", { name: "Pay the fee and claim" }).click();
  await expect(gift.getByRole("heading", { name: "0.5 ETH is yours" })).toBeVisible();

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

async function claimKeyOf(link: string) {
  const abi = parseAbi([
    "struct Bucket { address creator; uint96 amountPerGift; address token; uint32 giftCount; uint32 claimedCount; bool closed; address claimKey; bytes32 salt; }",
    "function getBucket(uint256) view returns (Bucket)",
  ]);
  // Third contract the local script deploys, so its address never changes.
  const address = "0x9fE46736679d2D9a65F0992F2272dE9f3c7fa6e0";
  return (await chain.readContract({ address, abi, functionName: "getBucket", args: [BigInt(link.split("/").pop()!)] })).claimKey;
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
