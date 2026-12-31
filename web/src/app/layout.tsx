import type { Metadata, Viewport } from "next";
import { Figtree, Onest } from "next/font/google";
import { TestnetNotice } from "@/components/header";
import { LanguageProvider } from "@/components/language";
import { Providers } from "@/components/providers";
import { requestLang, requestMessages } from "@/lib/request-lang";
import "./globals.css";

const figtree = Figtree({ variable: "--font-figtree", subsets: ["latin"] });
// Figtree has no Russian letters. This one looks close to it and only loads when Russian text is on the page.
const onest = Onest({ variable: "--font-onest", subsets: ["cyrillic", "latin"], preload: false });

const title = "Gift Buckets";

export async function generateMetadata(): Promise<Metadata> {
  const { description, locale } = await requestMessages();
  return {
    metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"),
    title: { default: title, template: `%s | ${title}` },
    description,
    openGraph: { title, description, url: "/", siteName: title, locale, type: "website" },
    twitter: { card: "summary_large_image", title, description },
  };
}

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5f8f6" },
    { media: "(prefers-color-scheme: dark)", color: "#0c1713" },
  ],
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const lang = await requestLang();
  return (
    <html lang={lang} className={`${figtree.variable} ${onest.variable} antialiased`}>
      <body className="min-h-dvh">
        <LanguageProvider initial={lang}>
          <Providers>
            <TestnetNotice />
            {children}
          </Providers>
        </LanguageProvider>
      </body>
    </html>
  );
}
