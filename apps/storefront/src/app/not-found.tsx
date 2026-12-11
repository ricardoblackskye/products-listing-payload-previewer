import Link from "next/link";
import type { ReactElement } from "react";

export default function NotFound(): ReactElement {
  return (
    <section data-testid="storefront-not-found" className="sf-not-found">
      <p className="sf-eyebrow">404 — Listing Unavailable</p>
      <h1 className="sf-not-found-title">This architectural piece could not be found</h1>
      <p className="sf-not-found-copy">
        The requested listing may have been sold, removed, or has not yet been published to the
        public storefront catalog.
      </p>
      <Link href="/" className="sf-btn sf-btn-primary">
        Return to Catalog
      </Link>
    </section>
  );
}
