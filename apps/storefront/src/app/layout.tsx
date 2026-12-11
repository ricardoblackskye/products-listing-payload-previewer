import type { Metadata } from "next";
import Link from "next/link";
import type { ReactElement, ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "Salvage Hub — Architectural Salvage Catalog",
  description: "Browse verified antique fixtures and architectural salvage pieces.",
};

interface RootLayoutProps {
  readonly children: ReactNode;
}

export default function RootLayout({ children }: RootLayoutProps): ReactElement {
  return (
    <html lang="en">
      <body>
        <div className="sf-shell">
          <header className="sf-header">
            <div className="sf-header-inner">
              <Link href="/" className="sf-brand">
                <span className="sf-brand-subtitle">Architectural Salvage Catalog</span>
                <span className="sf-brand-title">Salvage Hub</span>
              </Link>
              <nav aria-label="Storefront navigation" className="sf-nav">
                <Link href="/" className="sf-nav-link">
                  Catalog
                </Link>
                <a href="/api/feed/google-merchant" className="sf-nav-link">
                  Feed XML
                </a>
                <a href="/api/feed/google-merchant?format=json" className="sf-nav-link">
                  Feed JSON
                </a>
              </nav>
            </div>
          </header>
          <main className="sf-main">{children}</main>
          <footer className="sf-footer">
            <div className="sf-footer-inner">
              <span>Salvage Hub — Verified Architectural Salvage &amp; Antique Fixtures</span>
              <span>Synchronized public catalog &amp; Google Merchant Center feed</span>
            </div>
          </footer>
        </div>
      </body>
    </html>
  );
}
