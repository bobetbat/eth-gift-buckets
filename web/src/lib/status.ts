export function bucketStatus(bucket: { closed: boolean; claimedCount: number; giftCount: number }) {
  if (bucket.closed) return "Withdrawn";
  return bucket.claimedCount === bucket.giftCount ? "All claimed" : "Open";
}
