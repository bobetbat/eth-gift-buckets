export function bucketStatus(bucket: { closed: boolean; claimedCount: number; giftCount: number }) {
  if (bucket.closed) return "withdrawn";
  return bucket.claimedCount === bucket.giftCount ? "claimed" : "open";
}
