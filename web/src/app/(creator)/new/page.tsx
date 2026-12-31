import type { Metadata } from "next";
import { CreateBucket } from "@/components/create-bucket";
import { RequireWallet } from "@/components/creator-wallet";
import { requestMessages } from "@/lib/request-lang";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await requestMessages()).titles.create };
}

export default function Page() {
  return (
    <RequireWallet page="create">
      <CreateBucket />
    </RequireWallet>
  );
}
