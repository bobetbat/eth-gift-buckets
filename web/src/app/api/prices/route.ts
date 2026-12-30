const symbols = ["ETH", "USDC", "USDT"];

async function price(symbol: string): Promise<[string, number][]> {
  try {
    const response = await fetch(`https://api.coinbase.com/v2/prices/${symbol}-USD/spot`, {
      next: { revalidate: 60 },
      signal: AbortSignal.timeout(4_000),
    });
    const amount = Number((await response.json())?.data?.amount);
    return Number.isFinite(amount) && amount > 0 ? [[symbol, amount]] : [];
  } catch {
    return []; // the app hides dollars for this token
  }
}

export async function GET() {
  const entries = (await Promise.all(symbols.map(price))).flat();
  return Response.json(Object.fromEntries(entries), { headers: { "Cache-Control": "public, max-age=30" } });
}
