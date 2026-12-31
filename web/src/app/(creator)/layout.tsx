import { Header } from "@/components/header";

export default function CreatorLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Header />
      <main className="mx-auto max-w-4xl px-4 pt-6 pb-16 sm:pt-10">{children}</main>
    </>
  );
}
