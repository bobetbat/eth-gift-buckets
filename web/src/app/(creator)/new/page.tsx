import type { Metadata } from "next";
import { CreateBucket } from "@/components/create-bucket";
import { RequireWallet } from "@/components/creator-wallet";

export const metadata: Metadata = { title: "New bucket" };

export default function Page() {
  return (
    <RequireWallet intro={<h1 className="text-2xl font-bold">Connect your wallet to make a bucket</h1>}>
      <CreateBucket />
    </RequireWallet>
  );
}
