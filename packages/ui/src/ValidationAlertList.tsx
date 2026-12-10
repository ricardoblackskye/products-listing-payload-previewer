import type { CSSProperties, ReactElement } from "react";
import type { ValidationFieldError } from "@salvage/types";

/** Props for rendering structured field validation errors from @salvage/types. */
export interface ValidationAlertListProps {
  readonly errors: readonly ValidationFieldError[];
  readonly title?: string;
  readonly className?: string;
}

const ALERT_CONTAINER_STYLE: CSSProperties = {
  backgroundColor: "#fef2f2",
  border: "1px solid #fecaca",
  borderRadius: "10px",
  padding: "12px 16px",
  color: "#7f1d1d",
  fontFamily: 'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
};

const HEADER_STYLE: CSSProperties = {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: "12px",
  marginBottom: "8px",
};

const TITLE_STYLE: CSSProperties = {
  fontSize: "0.875rem",
  fontWeight: 700,
  color: "#991b1b",
};

const COUNT_STYLE: CSSProperties = {
  fontSize: "0.75rem",
  fontWeight: 600,
  color: "#b91c1c",
  backgroundColor: "#fee2e2",
  border: "1px solid #fca5a5",
  borderRadius: "9999px",
  padding: "1px 8px",
};

const LIST_STYLE: CSSProperties = {
  margin: 0,
  paddingLeft: "18px",
  display: "flex",
  flexDirection: "column",
  gap: "4px",
  fontSize: "0.8125rem",
  lineHeight: 1.45,
};

const ITEM_STYLE: CSSProperties = {
  color: "#7f1d1d",
};

const FIELD_STYLE: CSSProperties = {
  fontWeight: 600,
  color: "#991b1b",
};

const CODE_STYLE: CSSProperties = {
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace',
  fontSize: "0.75rem",
  color: "#991b1b",
  backgroundColor: "#fee2e2",
  padding: "1px 5px",
  borderRadius: "4px",
};

/** Pure RSC-compatible alert list for Zod/preflight validation errors; returns null when empty. */
export function ValidationAlertList({
  errors,
  title = "Validation issues",
  className,
}: ValidationAlertListProps): ReactElement | null {
  if (errors.length === 0) {
    return null;
  }

  const trimmedClassName = className?.trim();
  const rootClassName = trimmedClassName
    ? `salvage-validation-alert-list ${trimmedClassName}`
    : "salvage-validation-alert-list";
  const issueCountLabel = `${errors.length} ${errors.length === 1 ? "issue" : "issues"}`;

  return (
    <div
      role="alert"
      data-testid="validation-alert-list"
      className={rootClassName}
      style={ALERT_CONTAINER_STYLE}
    >
      <div style={HEADER_STYLE}>
        <strong style={TITLE_STYLE}>{title}</strong>
        <span style={COUNT_STYLE}>{issueCountLabel}</span>
      </div>
      <ul style={LIST_STYLE}>
        {errors.map((error, index) => (
          <li key={`${error.field}-${error.code}-${index}`} style={ITEM_STYLE}>
            <span style={FIELD_STYLE}>{error.field}</span>: {error.message}{" "}
            <code style={CODE_STYLE}>({error.code})</code>
          </li>
        ))}
      </ul>
    </div>
  );
}
