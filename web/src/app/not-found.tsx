"use client";

import { useLang } from "@/components/language";

export default function NotFound() {
  const { t } = useLang();
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-4 text-center">
      <h1 className="text-3xl font-bold">{t.notFound.title}</h1>
      <p className="mt-3 text-lg text-muted">{t.notFound.text}</p>
    </main>
  );
}
