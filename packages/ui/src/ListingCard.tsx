import type { CSSProperties, ReactElement, ReactNode } from "react";
import type { ConditionGrade, Listing } from "@salvage/types";
import { CONDITION_GRADE_LABELS, formatDimensions, formatPrice } from "./formatters.js";

/** Props for the shared antique/salvage listing preview card. */
export interface ListingCardProps {
  readonly listing: Pick<
    Listing,
    | "sku"
    | "title"
    | "price"
    | "currency"
    | "periodEra"
    | "dimensions"
    | "conditionGrade"
    | "mediaUrls"
  >;
  readonly className?: string;
  readonly footer?: ReactNode;
}

const CARD_STYLE: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  backgroundColor: "#fcfaf6",
  border: "1px solid #ddd6ca",
  borderRadius: "12px",
  overflow: "hidden",
  boxShadow: "0 1px 3px rgba(28, 25, 23, 0.08)",
  color: "#1c1917",
  fontFamily: 'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
};

const MEDIA_FRAME_STYLE: CSSProperties = {
  position: "relative",
  width: "100%",
  aspectRatio: "4 / 3",
  backgroundColor: "#f3efe7",
  borderBottom: "1px solid #e7e1d6",
  overflow: "hidden",
};

const MEDIA_IMAGE_STYLE: CSSProperties = {
  width: "100%",
  height: "100%",
  objectFit: "cover",
  display: "block",
};

const MEDIA_PLACEHOLDER_STYLE: CSSProperties = {
  width: "100%",
  height: "100%",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  padding: "16px",
  color: "#78716c",
  fontSize: "0.875rem",
  letterSpacing: "0.01em",
};

const BODY_STYLE: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: "10px",
  padding: "16px",
  flex: "1 1 auto",
};

const BADGE_BASE_STYLE: CSSProperties = {
  display: "inline-flex",
  alignSelf: "flex-start",
  alignItems: "center",
  padding: "2px 10px",
  borderRadius: "9999px",
  border: "1px solid transparent",
  fontSize: "0.75rem",
  fontWeight: 600,
  lineHeight: 1.5,
  letterSpacing: "0.01em",
};

const CONDITION_BADGE_STYLES: Readonly<Record<ConditionGrade, CSSProperties>> = {
  EXCELLENT: {
    backgroundColor: "#ecfdf5",
    color: "#065f46",
    borderColor: "#a7f3d0",
  },
  VERY_GOOD: {
    backgroundColor: "#f0f9ff",
    color: "#075985",
    borderColor: "#bae6fd",
  },
  GOOD: {
    backgroundColor: "#fefce8",
    color: "#854d0e",
    borderColor: "#fde68a",
  },
  FAIR: {
    backgroundColor: "#fff7ed",
    color: "#9a3412",
    borderColor: "#fed7aa",
  },
  RESTORATION_REQUIRED: {
    backgroundColor: "#fef2f2",
    color: "#991b1b",
    borderColor: "#fecaca",
  },
};

const TITLE_STYLE: CSSProperties = {
  margin: 0,
  fontSize: "1.0625rem",
  fontWeight: 600,
  lineHeight: 1.35,
  color: "#1c1917",
};

const PRICE_STYLE: CSSProperties = {
  margin: 0,
  fontSize: "1.125rem",
  fontWeight: 700,
  color: "#292524",
};

const DETAILS_LIST_STYLE: CSSProperties = {
  margin: "4px 0 0",
  paddingTop: "10px",
  borderTop: "1px solid #ece6db",
  display: "grid",
  gridTemplateColumns: "auto 1fr",
  columnGap: "12px",
  rowGap: "6px",
  fontSize: "0.8125rem",
  lineHeight: 1.4,
};

const DETAIL_TERM_STYLE: CSSProperties = {
  color: "#78716c",
  fontWeight: 500,
};

const DETAIL_VALUE_STYLE: CSSProperties = {
  margin: 0,
  color: "#44403c",
  fontWeight: 500,
  wordBreak: "break-word",
};

const FOOTER_STYLE: CSSProperties = {
  padding: "12px 16px",
  borderTop: "1px solid #e7e1d6",
  backgroundColor: "#f8f4ec",
};

/** Pure RSC-compatible card displaying an architectural salvage listing summary. */
export function ListingCard({ listing, className, footer }: ListingCardProps): ReactElement {
  const trimmedClassName = className?.trim();
  const rootClassName = trimmedClassName
    ? `salvage-listing-card ${trimmedClassName}`
    : "salvage-listing-card";
  const primaryImageUrl = listing.mediaUrls[0];
  const conditionBadgeStyle: CSSProperties = {
    ...BADGE_BASE_STYLE,
    ...CONDITION_BADGE_STYLES[listing.conditionGrade],
  };

  return (
    <article
      data-testid="listing-card"
      data-sku={listing.sku}
      data-condition={listing.conditionGrade}
      className={rootClassName}
      style={CARD_STYLE}
    >
      <div style={MEDIA_FRAME_STYLE}>
        {primaryImageUrl ? (
          <img src={primaryImageUrl} alt={listing.title} loading="lazy" style={MEDIA_IMAGE_STYLE} />
        ) : (
          <div
            role="img"
            aria-label="No image available"
            data-testid="listing-image-placeholder"
            style={MEDIA_PLACEHOLDER_STYLE}
          >
            No image available
          </div>
        )}
      </div>

      <div style={BODY_STYLE}>
        <span
          data-testid="condition-badge"
          data-condition={listing.conditionGrade}
          style={conditionBadgeStyle}
        >
          {CONDITION_GRADE_LABELS[listing.conditionGrade]}
        </span>

        <h3 style={TITLE_STYLE}>{listing.title}</h3>

        <p data-testid="listing-price" style={PRICE_STYLE}>
          {formatPrice(listing.price, listing.currency)}
        </p>

        <dl style={DETAILS_LIST_STYLE}>
          <dt style={DETAIL_TERM_STYLE}>SKU</dt>
          <dd data-testid="listing-sku" style={DETAIL_VALUE_STYLE}>
            {listing.sku}
          </dd>

          <dt style={DETAIL_TERM_STYLE}>Era</dt>
          <dd data-testid="listing-era" style={DETAIL_VALUE_STYLE}>
            {listing.periodEra}
          </dd>

          <dt style={DETAIL_TERM_STYLE}>Dimensions</dt>
          <dd data-testid="listing-dimensions" style={DETAIL_VALUE_STYLE}>
            {formatDimensions(listing.dimensions)}
          </dd>
        </dl>
      </div>

      {footer !== undefined && footer !== null ? (
        <div data-testid="listing-card-footer" style={FOOTER_STYLE}>
          {footer}
        </div>
      ) : null}
    </article>
  );
}
