import { ConditionGradeSchema, type ConditionGrade, type Listing } from "@salvage/types";
import { CONDITION_GRADE_LABELS, ListingCard } from "@salvage/ui";
import Link from "next/link";
import type { ReactElement } from "react";
import { toStorefrontCardProps } from "../index.js";
import { listPublishedListings } from "../lib/catalog.js";
import { getListingRepository } from "../lib/runtime.js";

export const dynamic = "force-dynamic";

interface StorefrontCatalogPageProps {
  readonly searchParams: Promise<{
    readonly q?: string | string[];
    readonly condition?: string | string[];
  }>;
}

function readSingleParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) {
    return value[0] ?? "";
  }
  return value ?? "";
}

export default async function StorefrontCatalogPage({
  searchParams,
}: StorefrontCatalogPageProps): Promise<ReactElement> {
  const resolvedParams = await searchParams;
  const query = readSingleParam(resolvedParams.q).trim();
  const rawCondition = readSingleParam(resolvedParams.condition).trim();
  const parsedCondition = ConditionGradeSchema.safeParse(rawCondition);
  const conditionGrade: ConditionGrade | undefined = parsedCondition.success
    ? parsedCondition.data
    : undefined;
  const hasActiveFilters = query.length > 0 || conditionGrade !== undefined;

  let listings: Listing[] = [];
  let loadError: string | null = null;

  try {
    listings = await listPublishedListings(getListingRepository(), {
      query: query.length > 0 ? query : undefined,
      conditionGrade,
    });
  } catch (error) {
    loadError =
      error instanceof Error ? error.message : "Unable to load published catalog listings.";
  }

  return (
    <div className="sf-catalog">
      <section className="sf-hero">
        <div className="sf-hero-top">
          <div>
            <p className="sf-eyebrow">Verified Inventory</p>
            <h1 className="sf-hero-title">Public Salvage Catalog</h1>
            <p className="sf-hero-copy">
              One-of-a-kind reclaimed architectural hardware, stained glass, mantels, and historic
              fixtures synchronized from the Salvage Hub catalog.
            </p>
          </div>
          <span data-testid="catalog-count" className="sf-count-pill">
            {listings.length} {listings.length === 1 ? "piece" : "pieces"} available
          </span>
        </div>

        <form
          key={`${query}::${conditionGrade ?? ""}`}
          method="GET"
          action="/"
          className="sf-filter-form"
        >
          <div className="sf-field">
            <label htmlFor="catalog-search" className="sf-label">
              Search catalog
            </label>
            <input
              id="catalog-search"
              type="search"
              name="q"
              defaultValue={query}
              placeholder="Search by SKU, title, era, or description..."
              data-testid="catalog-search-input"
              className="sf-input"
            />
          </div>

          <div className="sf-field">
            <label htmlFor="catalog-condition" className="sf-label">
              Condition grade
            </label>
            <select
              id="catalog-condition"
              name="condition"
              defaultValue={conditionGrade ?? ""}
              data-testid="catalog-condition-select"
              className="sf-select"
            >
              <option value="">All conditions</option>
              {ConditionGradeSchema.options.map((grade) => (
                <option key={grade} value={grade}>
                  {CONDITION_GRADE_LABELS[grade]}
                </option>
              ))}
            </select>
          </div>

          <div className="sf-filter-actions">
            <button
              type="submit"
              data-testid="catalog-filter-submit"
              className="sf-btn sf-btn-primary"
            >
              Filter
            </button>
            {hasActiveFilters ? (
              <Link href="/" className="sf-btn sf-btn-secondary">
                Reset
              </Link>
            ) : null}
          </div>
        </form>
      </section>

      {loadError !== null ? (
        <div role="alert" data-testid="catalog-load-error" className="sf-alert-error">
          Catalog unavailable: {loadError}
        </div>
      ) : listings.length === 0 ? (
        <section data-testid="catalog-empty-state" className="sf-empty">
          <h2 className="sf-empty-title">No published pieces match your view</h2>
          <p className="sf-empty-copy">
            {hasActiveFilters
              ? "Try clearing your search terms or selecting a different condition grade."
              : "No synced architectural salvage items are currently published in the catalog."}
          </p>
          {hasActiveFilters ? (
            <Link href="/" className="sf-btn sf-btn-secondary">
              View all published pieces
            </Link>
          ) : null}
        </section>
      ) : (
        <section data-testid="storefront-catalog-grid" className="sf-grid">
          {listings.map((listing) => (
            <ListingCard
              key={listing.id}
              {...toStorefrontCardProps(listing)}
              footer={
                <Link
                  href={`/listings/${encodeURIComponent(listing.sku)}`}
                  data-testid={`catalog-item-${listing.sku}`}
                  className="sf-card-link"
                >
                  View piece details →
                </Link>
              }
            />
          ))}
        </section>
      )}
    </div>
  );
}
