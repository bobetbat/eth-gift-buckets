import {
  type Address,
  type Hash,
  type Hex,
  type TransactionSerializableEIP1559,
  decodeFunctionData,
  encodeErrorResult,
  encodeFunctionResult,
  keccak256,
  multicall3Abi,
  numberToHex,
  parseGwei,
  parseTransaction,
  toFunctionSelector,
} from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { mainnet } from "viem/chains";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { giftBucketsAbi as abi } from "./abi";
import { contractAddress } from "./config";
import { contractErrorName, readableError } from "./errors";
import { claimFeeReserve, claimFromReserve } from "./fees";
import { messages } from "./i18n";
import { claimTypedData } from "./password";
import { bucketFrom, confirmed } from "./tx";
import { wagmiConfig as config } from "./wagmi";

const GAS = 144_000n;
const GET_BALANCE = toFunctionSelector("getEthBalance(address)"); // Multicall3's own balance reader
const zeros = `0x${"0".repeat(64)}` as Hash;
type Tx = TransactionSerializableEIP1559 & { hash: Hash; nonce: number; from: Address };
class RpcError extends Error {}

/** A mainnet node as geth behaves, where Foundry's differs: low-priced transactions wait, block later ones and count
 *  as pending; replacing one needs 10% more; and a wallet must be able to pay for everything it has waiting. */
class Node {
  key = privateKeyToAccount(generatePrivateKey());
  baseFee = parseGwei("0.1");
  balance = 0n;
  gifts = 5;
  closed = false;
  claimed: Address[] = [];
  nonce = 0;
  pool = new Map<number, Tx>();
  blocks: Tx[][] = [[]];
  receipts = new Map<Hash, "0x1" | "0x0">();
  down: (method: string) => boolean = () => false;

  handle(method: string, params: never[]): unknown {
    const [first, second] = params as unknown[];
    switch (method) {
      case "eth_chainId":
        return "0x1";
      case "eth_blockNumber":
        return numberToHex(this.blocks.length - 1);
      case "eth_getBlockByNumber":
        return this.block(typeof first === "string" && first.startsWith("0x") ? Number(first) : this.blocks.length - 1, second);
      case "eth_maxPriorityFeePerGas":
        return "0xa"; // what a public mainnet server really suggested
      case "eth_getBalance":
        return numberToHex(this.balance);
      case "eth_getTransactionCount": {
        let next = this.nonce;
        if (second === "pending") while (this.pool.has(next)) next++;
        return numberToHex(next);
      }
      case "eth_estimateGas":
        if ((first as { maxFeePerGas?: Hex }).maxFeePerGas && !this.balance)
          throw new RpcError("insufficient funds for transfer");
        this.run((first as { data: Hex }).data);
        return numberToHex(GAS);
      case "eth_call": {
        const { to, data } = first as { to: Address; data: Hex };
        if (to.toLowerCase() !== mainnet.contracts.multicall3.address.toLowerCase()) return this.run(data);
        // On mainnet the app bundles its reads through this shared contract.
        const { args } = decodeFunctionData({ abi: multicall3Abi, data });
        const result = (args![0] as readonly { callData: Hex }[]).map(({ callData }) => ({
          success: true,
          returnData: callData.startsWith(GET_BALANCE) ? numberToHex(this.balance, { size: 32 }) : this.run(callData),
        }));
        return encodeFunctionResult({ abi: multicall3Abi, functionName: "aggregate3", result });
      }
      case "eth_sendRawTransaction":
        return this.accept(first as Hex);
      case "eth_getTransactionByHash": {
        const tx = [...this.pool.values(), ...this.blocks.flat()].find((t) => t.hash === first);
        return tx ? this.format(tx, this.blocks.findIndex((b) => b.includes(tx))) : null;
      }
      case "eth_getTransactionReceipt": {
        const status = this.receipts.get(first as Hash);
        if (!status) return null;
        const at = this.blocks.findIndex((b) => b.some((t) => t.hash === first));
        return { transactionHash: first, status, blockNumber: numberToHex(at), blockHash: zeros, logs: [], gasUsed: "0x1", cumulativeGasUsed: "0x1", effectiveGasPrice: "0x1", transactionIndex: "0x0", type: "0x2" };
      }
    }
    throw new RpcError(`the method ${method} does not exist`);
  }

  run(data: Hex): Hex {
    const { functionName, args } = decodeFunctionData({ abi, data });
    if (functionName === "hasClaimed")
      return encodeFunctionResult({ abi, functionName, result: this.claimed.includes(args[1]) });
    if (functionName === "bucketIdsOf") return encodeFunctionResult({ abi, functionName, result: [1n] });
    if (functionName === "getBucket")
      return encodeFunctionResult({
        abi,
        functionName,
        result: { creator: this.key.address, amountPerGift: 1n, token: this.key.address, giftCount: this.gifts, claimedCount: this.claimed.length, closed: this.closed, claimKey: this.key.address, salt: zeros },
      });
    if (functionName === "claim") {
      const refuse = (errorName: "BucketClosed" | "BucketEmpty" | "AlreadyClaimed") => {
        throw Object.assign(new RpcError("execution reverted"), { data: encodeErrorResult({ abi, errorName }) });
      };
      if (this.closed) refuse("BucketClosed");
      if (this.claimed.length === this.gifts) refuse("BucketEmpty");
      if (this.claimed.includes(args[1])) refuse("AlreadyClaimed");
    }
    return "0x";
  }

  accept(raw: Hex): Hash {
    const parsed = parseTransaction(raw as `0x02${string}`) as TransactionSerializableEIP1559;
    const tx = { ...parsed, hash: keccak256(raw), nonce: parsed.nonce ?? 0, from: this.key.address } as Tx;
    const old = this.pool.get(tx.nonce);
    if (old?.hash === tx.hash || this.receipts.has(tx.hash)) throw new RpcError("already known");
    if (tx.nonce < this.nonce) throw new RpcError("nonce too low");
    const cost = (t: Tx) => t.gas! * t.maxFeePerGas! + (t.value ?? 0n);
    const waiting = [...this.pool.values()].filter((t) => t !== old).reduce((sum, t) => sum + cost(t), 0n);
    if (cost(tx) + waiting > this.balance) throw new RpcError("insufficient funds for gas * price + value");
    if (old && [tx.maxFeePerGas! * 10n < old.maxFeePerGas! * 11n, tx.maxPriorityFeePerGas! * 10n < old.maxPriorityFeePerGas! * 11n].some(Boolean))
      throw new RpcError("replacement transaction underpriced");
    this.pool.set(tx.nonce, tx);
    return tx.hash;
  }

  mine() {
    const block: Tx[] = [];
    for (let tx = this.pool.get(this.nonce); tx; tx = this.pool.get(this.nonce)) {
      const room = tx.maxFeePerGas! - this.baseFee;
      const tip = room < tx.maxPriorityFeePerGas! ? room : tx.maxPriorityFeePerGas!;
      if (tip < parseGwei("0.01")) break; // builders skip transactions that pay them next to nothing
      let status: "0x1" | "0x0" = "0x1";
      if (tx.data && tx.data !== "0x")
        try {
          this.run(tx.data);
          this.claimed.push(decodeFunctionData({ abi, data: tx.data }).args![1] as Address);
        } catch {
          status = "0x0";
        }
      this.balance -= GAS * (this.baseFee + tip);
      this.pool.delete(this.nonce++);
      this.receipts.set(tx.hash, status);
      block.push(tx);
    }
    this.blocks.push(block);
  }

  format(tx: Tx, at: number) {
    return { hash: tx.hash, from: tx.from, to: tx.to ?? null, nonce: numberToHex(tx.nonce), value: numberToHex(tx.value ?? 0n), input: tx.data ?? "0x", gas: numberToHex(tx.gas!), type: "0x2", maxFeePerGas: numberToHex(tx.maxFeePerGas!), maxPriorityFeePerGas: numberToHex(tx.maxPriorityFeePerGas!), chainId: "0x1", blockNumber: at < 0 ? null : numberToHex(at), blockHash: at < 0 ? null : zeros, transactionIndex: at < 0 ? null : "0x0", r: zeros, s: zeros, v: "0x0" };
  }
  block(at: number, full: unknown) {
    return { number: numberToHex(at), hash: zeros, parentHash: zeros, timestamp: "0x1", baseFeePerGas: numberToHex(this.baseFee), gasLimit: "0x1", gasUsed: "0x1", difficulty: "0x0", size: "0x1", transactions: this.blocks[at].map((t) => (full ? this.format(t, at) : t.hash)) };
  }
}

let node: Node;
let sends = 0;
beforeEach(async () => {
  node = new Node();
  sends = 0;
  vi.stubGlobal("fetch", async (_: string, init: { body: string }) => {
    const { id, method, params = [] } = JSON.parse(init.body);
    if (method === "eth_sendRawTransaction") sends++;
    if (node.down(method)) return new Response("busy", { status: 503 });
    try {
      return Response.json({ jsonrpc: "2.0", id, result: node.handle(method, params) });
    } catch (e) {
      if (!(e instanceof RpcError)) throw e;
      const { message, data } = e as RpcError & { data?: Hex };
      return Response.json({ jsonrpc: "2.0", id, error: { code: data ? 3 : -32000, message, data } });
    }
  });
  node.balance = (await claimFeeReserve(config)) * BigInt(node.gifts);
  vi.useFakeTimers();
  setInterval(() => node.mine(), 12_000);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const person = () => privateKeyToAccount(generatePrivateKey()).address;
async function claim(recipient = person()) {
  const signature = await node.key.signTypedData(claimTypedData(1n, recipient));
  return claimFromReserve(config, node.key, [1n, recipient, signature]);
}
/** Lets simulated time pass until the promise settles. */
async function settle<T>(work: Promise<T>, seconds = 400) {
  let result: { value?: T; error?: unknown; after: number } | undefined;
  const start = Date.now();
  const after = () => (Date.now() - start) / 1000;
  work.then((value) => (result = { value, after: after() }), (error) => (result = { error, after: after() }));
  for (let i = 0; i < seconds && !result; i++) await vi.advanceTimersByTimeAsync(1_000);
  if (!result) throw new Error("still waiting");
  return result;
}
/** The same, for work that has to succeed. */
async function success<T>(work: Promise<T>) {
  const { value, error, after } = await settle(work);
  if (error) throw error;
  return { value: value as T, after };
}

test("a claim is paid from the reserve, even when the server suggests almost no tip", async () => {
  const { value, after } = await success(claim());
  expect(value).toMatchObject({ paid: true });
  expect(node.receipts.get((value as { hash: Hash }).hash)).toBe("0x1");
  expect(after).toBeLessThan(20);
  expect(sends).toBe(1);
});

test("a claim is sent once and paid when its server stops working just as it takes the claim", async () => {
  const answer = fetch;
  let broken: string | undefined;
  const asked = new Set<string>();
  vi.stubGlobal("fetch", async (url: string, init: { body: string }) => {
    if (url === broken) throw new TypeError("Failed to fetch");
    const response = await answer(url, init as RequestInit);
    if (!broken && init.body.includes("eth_sendRawTransaction")) {
      broken = url; // the claim arrived, but the reply is lost
      throw new TypeError("Failed to fetch");
    }
    asked.add(url);
    return response;
  });
  const { value } = await success(claim());
  expect(value).toMatchObject({ paid: true });
  expect(node.receipts.get((value as { hash: Hash }).hash)).toBe("0x1");
  expect(node.nonce).toBe(1);
  expect(asked.size).toBe(2);
});

test("a fee jump after someone claims does not block anyone", async () => {
  const first = claim();
  await vi.advanceTimersByTimeAsync(3_000);
  expect(node.pool.size).toBe(1);
  node.baseFee *= 7n; // more than the first claim offered
  const all = [first, claim(), claim()];
  await success(Promise.all(all));
  expect(node.claimed.length).toBe(3);
  expect(new Set(node.claimed).size).toBe(3);
});

test("a stuck claim left by someone who closed the page does not block the next person", async () => {
  const signature = await node.key.signTypedData(claimTypedData(1n, person()));
  node.accept(
    await node.key.signTransaction({
      type: "eip1559", chainId: 1, nonce: 0, gas: 170_000n, to: contractAddress, data: signature,
      maxFeePerGas: node.baseFee / 2n, maxPriorityFeePerGas: parseGwei("0.02"),
    }),
  );
  const { value, after } = await success(claim());
  expect(value).toMatchObject({ paid: true });
  expect(after).toBeLessThan(90);
});

test("five people claiming at the same moment are all paid, within the reserve", async () => {
  const { value } = await success(Promise.all(Array.from({ length: 5 }, () => claim())));
  expect(value.every((r) => r.paid)).toBe(true);
  expect(node.claimed.length).toBe(5);
  expect([...node.receipts.values()]).not.toContain("0x0"); // nothing wasted
  expect(node.balance).toBeGreaterThan(0n);
});

test("when a sudden fee jump leaves five people waiting, some are paid and nobody gets an error", async () => {
  const all = Array.from({ length: 5 }, () => claim());
  await vi.advanceTimersByTimeAsync(5_000);
  node.baseFee *= 7n; // far beyond what the network allows between two blocks
  const { value, after } = await success(Promise.all(all));
  const paid = value.filter((r) => r.paid).length;
  expect(paid).toBeGreaterThan(0);
  expect(value.filter((r) => !r.paid)).toEqual(Array(5 - paid).fill({ paid: false, reason: "slow" }));
  expect(after).toBeLessThan(330);
});

test("a server that is slow to show a claim does not make a paid person pay", async () => {
  node.gifts = 1;
  const recipient = person();
  const run = node.run.bind(node);
  let behind = 1; // the first answer is out of date
  node.run = (data) => {
    const result = run(data);
    if (result === encodeFunctionResult({ abi, functionName: "hasClaimed", result: true }) && behind-- > 0)
      return encodeFunctionResult({ abi, functionName: "hasClaimed", result: false });
    return result;
  };
  node.claimed = [recipient];
  node.gifts = 2;
  node.balance = 0n;
  node.handle = new Proxy(node.handle, {
    apply: (target, _, [method, params]) =>
      method === "eth_estimateGas" ? numberToHex(GAS) : target.call(node, method, params),
  });
  expect((await success(claim(recipient))).value).toMatchObject({ paid: true });
});

test("an empty reserve is reported at once, so the person can pay the fee", async () => {
  node.balance = 0n;
  const { value, after } = await success(claim());
  expect(value).toEqual({ paid: false, reason: "empty" });
  expect(after).toBeLessThan(2);
  expect(sends).toBe(0);
});

test("a nearly empty reserve still pays when it covers today's price", async () => {
  node.gifts = 1;
  node.balance = GAS * 2n * node.baseFee;
  expect((await success(claim())).value).toMatchObject({ paid: true });
});

test("a lost reply does not send the claim twice or report a failure", async () => {
  const handle = node.handle.bind(node);
  node.handle = (method, params) => {
    const result = handle(method, params);
    if (method === "eth_sendRawTransaction") node.down = (m) => m === "eth_sendRawTransaction"; // accepted, then silence
    return result;
  };
  const original = node.accept.bind(node);
  node.accept = (raw) => {
    original(raw);
    throw new RpcError("already known");
  };
  expect((await success(claim())).value).toMatchObject({ paid: true });
  expect(node.nonce).toBe(1);
});

test("a closed bucket is refused straight away and costs nothing", async () => {
  node.closed = true;
  const { error, after } = await settle(claim());
  expect(contractErrorName(error)).toBe("BucketClosed");
  expect(after).toBeLessThan(3);
  expect(sends).toBe(0);
});

test("without a connection the person is told, instead of waiting for minutes", async () => {
  node.down = () => true;
  const { error, after } = await settle(claim());
  expect(error).toBeDefined();
  expect(after).toBeLessThan(60);
});

const transfer = (value: bigint, to: Address, price: bigint) =>
  node.key.signTransaction({ type: "eip1559", chainId: 1, nonce: 0, gas: 21_000n, to, value, maxFeePerGas: price, maxPriorityFeePerGas: price });

test("a transaction cancelled in the wallet is never reported as done", async () => {
  const hash = node.accept(await transfer(5n, person(), node.baseFee / 2n));
  const waiting = confirmed(config, hash);
  void waiting.catch(() => {});
  await vi.advanceTimersByTimeAsync(5_000);
  node.accept(await transfer(0n, node.key.address, node.baseFee * 3n));
  expect(readableError((await settle(waiting)).error, messages.en)).toContain("cancelled in your wallet");
});

test("a paid bucket is found by its claim key when its receipt cannot be read", async () => {
  node.down = (method) => method === "eth_getTransactionReceipt";
  const payment = { creator: node.key.address, claimKey: node.key.address, password: "", hash: zeros };
  expect((await success(bucketFrom(config, payment))).value).toBe(1n);
  const other = await settle(bucketFrom(config, { ...payment, claimKey: person() }));
  expect(readableError(other.error, messages.en)).toContain("could not confirm it yet");
});

