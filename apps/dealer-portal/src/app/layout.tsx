import type { Metadata } from "next";
import type { ReactElement, ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "Salvage Hub — Dealer Portal",
  description:
    "Stage architectural salvage listings, validate Wix readiness, and orchestrate catalog syncs.",
};

interface RootLayoutProps {
  readonly children: ReactNode;
}

export default function RootLayout({ children }: RootLayoutProps): ReactElement {
  return (
    <html lang="en">
      <body>
        <div className="dp-shell">
          <header className="dp-header">
            <div className="dp-header-inner">
              <div>
                <p className="dp-eyebrow">Architectural Salvage Catalog</p>
                <h1 className="dp-site-title">Salvage Hub Dealer Portal</h1>
              </div>
              <p className="dp-site-subtitle">
                Stage pieces, verify Wix readiness, and orchestrate catalog syncs
              </p>
            </div>
          </header>
          <main className="dp-main">{children}</main>
        </div>
      </body>
    </html>
  );
}
