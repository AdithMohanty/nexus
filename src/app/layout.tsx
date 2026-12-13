import type { Metadata } from "next";
import Link from "next/link";
import { Geist, Geist_Mono } from "next/font/google";
import { BRAND } from "@/lib/brand";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: BRAND.name, template: `%s · ${BRAND.name}` },
  description: `${BRAND.tagline} Verify AI-generated COBOL changes before they reach production.`,
};

function Logo() {
  return (
    <span className="flex items-center gap-2.5">
      <span aria-hidden className="grid h-6 w-6 place-items-center rounded-md border border-line-strong bg-panel-2">
        <span className="flex gap-[3px]">
          <span className="h-3 w-[3px] rounded-sm bg-pass" />
          <span className="h-3 w-[3px] rounded-sm bg-fg/70" />
        </span>
      </span>
      <span className="font-semibold tracking-tight"><span className="hidden sm:inline">{BRAND.name}</span><span className="sm:hidden">{BRAND.short}</span></span>
    </span>
  );
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className={`${geistSans.variable} ${geistMono.variable} min-h-screen antialiased`}>
        <header className="sticky top-0 z-40 border-b border-line bg-bg/80 backdrop-blur">
          <nav className="mx-auto flex h-14 max-w-7xl items-center justify-between px-4 sm:px-6">
            <Link href="/" className="text-sm"><Logo /></Link>
            <div className="flex items-center gap-1 text-sm">
              <Link href="/app" className="rounded-md px-3 py-1.5 text-muted hover:bg-panel-2 hover:text-fg">Projects</Link>
              <Link href="/verify" className="hidden rounded-md px-3 py-1.5 text-muted hover:bg-panel-2 hover:text-fg sm:inline">Quick verify</Link>
              <Link
                href="/app/carddemo/workbench"
                className="whitespace-nowrap rounded-md bg-fg px-3 py-1.5 font-medium text-bg hover:bg-fg/90"
              >
                Open workbench
              </Link>
            </div>
          </nav>
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
