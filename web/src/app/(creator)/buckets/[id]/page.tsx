import type { Metadata } from "next";
import { RequireWallet } from "@/components/creator-wallet";
import { ManageBucket } from "@/components/manage-bucket";
import { requestMessages } from "@/lib/request-lang";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await requestMessages()).titles.manage };
}

export default async function Page({ params }: PageProps<"/buckets/[id]">) {
  const { id } = await params;
  return (
    <RequireWallet page="manage">
      <ManageBucket id={id} />
    </RequireWallet>
  );
}
