import { BucketList } from "@/components/bucket-list";
import { RequireWallet } from "@/components/creator-wallet";

export default function Page() {
  return (
    <RequireWallet
      intro={
        <>
          <h1 className="text-3xl font-bold">Give crypto to people who have never used it</h1>
          <p className="mt-3 text-lg text-muted">
            Fill a bucket with equal gifts, then share its link and password. Whatever nobody claims, you can take back.
          </p>
        </>
      }
    >
      <BucketList />
    </RequireWallet>
  );
}
