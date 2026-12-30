import type { Metadata } from "next";
import { RequireWallet } from "@/components/creator-wallet";
import { ManageBucket } from "@/components/manage-bucket";

export const metadata: Metadata = { title: "Manage bucket" };

export default async function Page({ params }: PageProps<"/buckets/[id]">) {
  const { id } = await params;
  return (
    <RequireWallet intro={<h1 className="text-2xl font-bold">Connect your wallet to manage this bucket</h1>}>
      <ManageBucket id={id} />
    </RequireWallet>
  );
}
