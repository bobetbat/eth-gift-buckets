import Link from "next/link";
import { CreatorWallet } from "@/components/creator-wallet";
import { Wordmark } from "@/components/ui";

export default function CreatorLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-2">
          <Link href="/" className="flex min-h-12 items-center rounded-lg" aria-label="Gift Buckets, my buckets">
            <Wordmark />
          </Link>
          <CreatorWallet />
        </div>
      </header>
      <main className="mx-auto max-w-4xl px-4 pt-6 pb-16 sm:pt-10">{children}</main>
    </>
  );
}
