import { createPublicClient } from "viem";
import { mainnet } from "viem/chains";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { firstToAnswer } from "./rpc";

const urls = ["https://one.test", "https://two.test", "https://three.test"];
type Reply = Response | "silent" | "unreachable";
const result = (value: unknown) => Response.json({ jsonrpc: "2.0", id: 1, result: value });
const refusal = (message: string, code = -32000, status = 200) =>
  Response.json({ jsonrpc: "2.0", id: 1, error: { code, message } }, { status });

let asked: string[];
let reply: (server: string) => Reply;
beforeEach(() => {
  asked = [];
  vi.useFakeTimers();
  vi.stubGlobal("fetch", (url: string, { signal }: RequestInit) => {
    const server = new URL(url).hostname.split(".")[0];
    asked.push(server);
    const answer = reply(server);
    if (answer === "unreachable") return Promise.reject(new TypeError("Failed to fetch"));
    if (answer !== "silent") return Promise.resolve(answer);
    return new Promise((_, reject) => signal?.addEventListener("abort", () => reject(signal.reason)));
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const client = () => createPublicClient({ chain: mainnet, transport: firstToAnswer(urls), cacheTime: 0 });
async function settle<T>(work: Promise<T>, seconds = 40) {
  const done = Promise.allSettled([work]);
  await vi.advanceTimersByTimeAsync(seconds * 1000);
  return (await done)[0];
}

test("only the first server is asked while it works", async () => {
  reply = () => result("0x5");
  const eth = client();
  for (let i = 0; i < 3; i++) expect(await settle(eth.getBlockNumber())).toMatchObject({ value: 5n });
  expect(asked).toEqual(["one", "one", "one"]);
});

test.each<[string, () => Reply]>([
  ["is over its limit", () => refusal("Rate limit exceeded", -32005, 429)],
  ["reports its limit as a normal answer", () => refusal("You've reached the usage limit for your current plan", -32001)],
  ["has shut down", () => new Response("<html>", { status: 521 })],
  ["does not offer the method", () => refusal("Method 'eth_call' is available for paid plans only", -32601)],
  ["is blocked", () => "unreachable"],
  ["never answers", () => "silent"],
])("the next server is asked when one %s, and it stays with that one", async (_, broken) => {
  reply = (server) => (server === "one" ? broken() : result("0x5"));
  const eth = client();
  expect(await settle(eth.getBlockNumber())).toMatchObject({ value: 5n });
  expect(asked).toEqual(["one", "two"]);
  expect(await settle(eth.getBlockNumber())).toMatchObject({ value: 5n });
  expect(asked).toEqual(["one", "two", "two"]);
});

test("it comes back to the first server when the others stop working", async () => {
  let broken = "one";
  reply = (server) => (server === broken ? "unreachable" : result("0x5"));
  const eth = client();
  await settle(eth.getBlockNumber());
  reply = (server) => (server === "one" ? result("0x6") : "unreachable");
  broken = "";
  expect(await settle(eth.getBlockNumber())).toMatchObject({ value: 6n });
  expect(asked).toEqual(["one", "two", "two", "three", "one"]);
});

test.each(["execution reverted", "nonce too low", "replacement transaction underpriced", "already known", "insufficient funds for gas"])(
  "'%s' is the network's answer, so no other server is asked",
  async (message) => {
    reply = () => refusal(message);
    const sent = await settle(client().sendRawTransaction({ serializedTransaction: "0x02" }));
    expect(sent).toMatchObject({ status: "rejected" });
    expect(asked).toEqual(["one"]);
  },
);

test("when every server fails, each is asked twice and the first error is reported", async () => {
  reply = (server) => (server === "one" ? new Response("busy", { status: 503 }) : "unreachable");
  const failed = await settle(client().getBlockNumber());
  expect(failed.status === "rejected" && String(failed.reason)).toContain("503");
  expect(asked).toEqual([...urls, ...urls].map((u) => new URL(u).hostname.split(".")[0]));
});
