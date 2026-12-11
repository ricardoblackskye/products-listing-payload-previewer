import {
  CONDITION_GRADE_LABELS,
  formatDimensions,
  formatPrice,
  formatSyncTimestamp,
} from "@salvage/ui";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactElement } from "react";
import { MediaGallery } from "../../../components/MediaGallery.js";
import { getPublishedListingBySku } from "../../../lib/catalog.js";
import { getListingRepository } from "../../../lib/runtime.js";

export const dynamic = "force-dynamic";

interface ListingDetailPageProps {
  readonly params: Promise<{
    readonly sku: string;
  }>;
}

export default async function ListingDetailPage({
  params,
}: ListingDetailPageProps): Promise<ReactElement> {
  const { sku: rawSku } = await params;

  let decodedSku: string;
  try {
    decodedSku = decodeURIComponent(rawSku);
  } catch {
    notFound();
  }

  const listing = await getPublishedListingBySku(getListingRepository(), decodedSku);
  if (!listing) {
    notFound();
  }

  const syncedTimestampLabel = formatSyncTimestamp(listing.lastSyncedAt) ?? "Verified";

  return (
    <article data-testid="listing-detail" data-sku={listing.sku} className="sf-detail">
      <Link href="/" data-testid="back-to-catalog" className="sf-back-link">
        ← Back to Catalog
      </Link>

      <div className="sf-detail-layout">
        <MediaGallery mediaUrls={listing.mediaUrls} title={listing.title} />

        <div className="sf-detail-panel">
          <span
            data-testid="detail-condition-badge"
            data-condition={listing.conditionGrade}
            className="sf-condition-pill"
          >
            {CONDITION_GRADE_LABELS[listing.conditionGrade]}
          </span>

          <h1 data-testid="detail-title" className="sf-detail-title">
            {listing.title}
          </h1>

          <p data-testid="detail-price" className="sf-detail-price">
            {formatPrice(listing.price, listing.currency)}
          </p>

          <dl className="sf-specs">
            <dt>SKU</dt>
            <dd data-testid="detail-sku" className="sf-mono">
              {listing.sku}
            </dd>

            <dt>Period / Era</dt>
            <dd data-testid="detail-era">{listing.periodEra}</dd>

            <dt>Dimensions</dt>
            <dd data-testid="detail-dimensions">{formatDimensions(listing.dimensions)}</dd>

            <dt>Wix Catalog ID</dt>
            <dd data-testid="detail-wix-id" className="sf-mono">
              {listing.wixProductId ?? "Synced"}
            </dd>

            <dt>Last Verified</dt>
            <dd data-testid="detail-synced-at">{syncedTimestampLabel}</dd>
          </dl>

          <section className="sf-description-section">
            <h2 className="sf-description-heading">Provenance &amp; Notes</h2>
            <p data-testid="listing-detail-description" className="sf-description-body">
              {listing.description}
            </p>
          </section>
        </div>
      </div>
    </article>
  );
}
