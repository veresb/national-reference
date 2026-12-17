import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "National Reference", template: "%s | National Reference" },
  description: "Country statistics compared with their peers, year by year and cabinet by cabinet.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-GB">
      <body className="font-sans antialiased">
        <header className="border-b border-[var(--rule)]">
          <div className="mx-auto max-w-6xl px-4 py-2 text-sm font-semibold">
            <Link href="/" prefetch={false} className="text-[var(--accent)] hover:underline">National Reference</Link>
          </div>
        </header>
        <main className="mx-auto max-w-6xl px-4 py-5">{children}</main>
      </body>
    </html>
  );
}
