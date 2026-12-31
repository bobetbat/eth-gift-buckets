import type { Metadata, Viewport } from "next";
import { Figtree } from "next/font/google";
import { TestnetNotice } from "@/components/header";
import { Providers } from "@/components/providers";
import "./globals.css";

const figtree = Figtree({ variable: "--font-figtree", subsets: ["latin"] });

const title = "Gift Buckets";
const description = "Fill a bucket with crypto gifts and share one password. Each person claims the same amount.";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"),
  title: { default: title, template: `%s | ${title}` },
  description,
  openGraph: { title, description, url: "/", siteName: title, locale: "en_US", type: "website" },
  twitter: { card: "summary_large_image", title, description },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5f8f6" },
    { media: "(prefers-color-scheme: dark)", color: "#0c1713" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${figtree.variable} antialiased`}>
      <body className="min-h-dvh">
        <Providers>
          <TestnetNotice />
          {children}
        </Providers>
      </body>
    </html>
  );
}
