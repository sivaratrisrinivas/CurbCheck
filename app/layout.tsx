import "@fontsource-variable/overpass";
import "./globals.css";
import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "CurbCheck", description: "Paste a used-car listing. Find out what to worry about.", robots: { index: false, follow: false } };

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en"><body><div className="page">
      <header className="top"><Link className="name" href="/">CurbCheck</Link>
        <nav><Link href="/evals">Does it work?</Link><a href="https://github.com/sivaratrisrinivas/curbcheck">Code</a></nav></header>
      {children}
    </div></body></html>
  );
}
