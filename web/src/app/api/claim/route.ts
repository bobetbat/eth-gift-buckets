import { type Hex, isAddress, isHex } from "viem";
import { relayClaim } from "@/lib/relayer";

const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 10;
// Per server process. Add a shared store before running more than one instance.
const recent = new Map<string, number[]>();

function limited(ip: string): boolean {
  const now = Date.now();
  if (recent.size > 5_000) recent.clear();
  const hits = (recent.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  hits.push(now);
  recent.set(ip, hits);
  return hits.length > MAX_PER_WINDOW;
}

export async function POST(request: Request) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "unknown";
  if (limited(ip)) return Response.json({ error: "TooManyRequests" }, { status: 429 });

  const body = await request.json().catch(() => null);
  const { bucketId, recipient, signature } = (body ?? {}) as Record<string, unknown>;
  const valid =
    typeof bucketId === "string" &&
    /^[1-9]\d{0,30}$/.test(bucketId) &&
    typeof recipient === "string" &&
    isAddress(recipient) &&
    isHex(signature) &&
    signature.length === 132;
  if (!valid) return Response.json({ error: "BadRequest" }, { status: 400 });

  const result = await relayClaim(BigInt(bucketId), recipient, signature as Hex);
  return "hash" in result
    ? Response.json(result)
    : Response.json({ error: result.error }, { status: result.status });
}
