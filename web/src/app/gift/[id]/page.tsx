import type { Metadata } from "next";
import { ClaimGift } from "@/components/claim-gift";

const title = "You have a gift";
const description = "Open it with the password you were sent. It is free to claim.";

export const metadata: Metadata = {
  title: { absolute: title },
  description,
  robots: { index: false, follow: false },
  openGraph: { title, description, type: "website", siteName: "Gift Buckets", locale: "en_US" },
  twitter: { card: "summary_large_image", title, description },
};

// This page has its own shell on purpose: recipients never see creator navigation.
export default async function Page({ params }: PageProps<"/gift/[id]">) {
  const { id } = await params;
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col px-4 py-6 sm:justify-center">
      <ClaimGift id={id} />
    </main>
  );
}
