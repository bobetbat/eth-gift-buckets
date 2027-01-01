import { randomUUID } from "node:crypto";
import { inflateSync } from "node:zlib";
import { BaseClient, type IKVStore, type IKeyManager, type ProtocolMessage, SessionStore, WebSocketTransport } from "@metamask/mobile-wallet-protocol-core";
import { PrivateKey, PublicKey, decrypt, encrypt } from "eciesjs";

/** Stands in for the MetaMask app: takes the link a phone would open it with, and approves over MetaMask's real relay. */
export async function approveInApp(link: string, address: string) {
  const packed = decodeURIComponent(link.match(/[?&]p=([^&#]+)/)![1]);
  const { sessionRequest: asked } = JSON.parse(inflateSync(Buffer.from(packed, "base64")).toString());
  if (asked.expiresAt < Date.now()) throw new Error("This link has run out.");

  const kvstore = memory();
  const transport = await WebSocketTransport.create({
    url: "wss://mm-sdk-relay.api.cx.metamask.io/connection/websocket",
    kvstore,
    websocket: WebSocket,
  });
  const app = new App(transport, keys, await SessionStore.create(kvstore));
  const channelId = randomUUID();
  const keyPair = keys.generateKeyPair();
  const session = {
    id: asked.id,
    channel: `session:${channelId}`,
    keyPair,
    theirPublicKey: new Uint8Array(Buffer.from(asked.publicKeyB64, "base64")),
    expiresAt: Date.now() + 3_600_000,
  };
  app.open(session);

  const { name, data } = asked.initialMessage.payload;
  const scopes = Object.entries<object>(data.params.optionalScopes);
  const sessionScopes = Object.fromEntries(scopes.map(([id, scope]) => [id, { ...scope, accounts: [`${id}:${address}`] }]));
  const say = (message: object) =>
    app.say(session.channel, { type: "message", payload: { name, data: { jsonrpc: "2.0", ...message } } });
  app.onRequest = ({ id, method }) =>
    void say({ id, result: method === "eth_accounts" ? [address] : method === "wallet_getSession" ? { sessionScopes } : null });

  await transport.connect();
  await transport.subscribe(session.channel);
  const publicKeyB64 = Buffer.from(keyPair.publicKey).toString("base64");
  await app.say(asked.channel, { type: "handshake-offer", payload: { publicKeyB64, channelId } });
  await say({ method: "wallet_sessionChanged", params: { sessionScopes } });
  await say({ id: data.id, result: { sessionScopes } });
  return () => transport.disconnect();
}

type Asked = { id: string; method: string };
class App extends BaseClient {
  onRequest: (request: Asked) => void = () => {};
  open(session: NonNullable<BaseClient["session"]>) {
    this.session = session;
    this.on("error", () => {});
  }
  say(channel: string, message: ProtocolMessage) {
    return this.sendMessage(channel, message);
  }
  protected handleMessage(message: ProtocolMessage) {
    const { data } = (message as { payload: { data: Asked } }).payload;
    if (data?.id) this.onRequest(data);
  }
}

const keys: IKeyManager = {
  generateKeyPair() {
    const key = new PrivateKey();
    return { privateKey: new Uint8Array(key.secret), publicKey: new Uint8Array(key.publicKey.toBytes(true)) };
  },
  encrypt: async (text, to) => Buffer.from(encrypt(to, Buffer.from(text))).toString("base64"),
  decrypt: async (text, key) => Buffer.from(decrypt(key, Buffer.from(text, "base64"))).toString(),
  validatePeerKey: (key) => void PublicKey.fromHex(Buffer.from(key).toString("hex")),
};

function memory(): IKVStore {
  const values = new Map<string, string>();
  return {
    get: async (key) => values.get(key) ?? null,
    set: async (key, value) => void values.set(key, value),
    delete: async (key) => void values.delete(key),
  };
}
