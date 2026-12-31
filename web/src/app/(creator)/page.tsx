import { BucketList } from "@/components/bucket-list";
import { RequireWallet } from "@/components/creator-wallet";

export default function Page() {
  return (
    <RequireWallet page="home">
      <BucketList />
    </RequireWallet>
  );
}
