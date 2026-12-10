"use client";

import { type FormEvent, type ReactElement, useMemo, useState } from "react";
import {
  ConditionGradeSchema,
  CreateListingInputSchema,
  DimensionUnitSchema,
  UpdateListingInputSchema,
  formatZodErrors,
  validateForWixSync,
  type ConditionGrade,
  type DimensionUnit,
  type Listing,
  type SyncStatus,
  type ValidationFieldError,
} from "@salvage/types";
import {
  CONDITION_GRADE_LABELS,
  ListingCard,
  SYNC_STATUS_LABELS,
  ValidationAlertList,
} from "@salvage/ui";

export interface ListingEditorProps {
  readonly mode: "create" | "edit";
  readonly initialListing?: Listing | null;
  readonly onSaved: (listing: Listing) => Promise<void> | void;
  readonly onCancel: () => void;
}

const PREVIEW_FALLBACK_ID = "00000000-0000-4000-8000-000000000000";

function parseMediaUrlsText(value: string): string[] {
  return value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

function parseFiniteNumber(value: string): number {
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return Number.NaN;
  }
  return Number(trimmed);
}

function getAllowedSyncStatusOptions(
  mode: "create" | "edit",
  initialStatus?: SyncStatus,
): readonly SyncStatus[] {
  if (mode === "create") {
    return ["DRAFT", "READY"];
  }
  if (initialStatus === "SYNCED") {
    return ["READY", "SYNCED"];
  }
  if (initialStatus === "FAILED") {
    return ["DRAFT", "READY", "FAILED"];
  }
  if (initialStatus === "SYNCING") {
    return ["SYNCING"];
  }
  return ["DRAFT", "READY"];
}

export function ListingEditor({
  mode,
  initialListing,
  onSaved,
  onCancel,
}: ListingEditorProps): ReactElement {
  const [sku, setSku] = useState<string>(initialListing?.sku ?? "");
  const [title, setTitle] = useState<string>(initialListing?.title ?? "");
  const [description, setDescription] = useState<string>(initialListing?.description ?? "");
  const [priceText, setPriceText] = useState<string>(
    initialListing ? String(initialListing.price) : "",
  );
  const [currency, setCurrency] = useState<string>(initialListing?.currency ?? "USD");
  const [periodEra, setPeriodEra] = useState<string>(initialListing?.periodEra ?? "");
  const [conditionGrade, setConditionGrade] = useState<ConditionGrade>(
    initialListing?.conditionGrade ?? "GOOD",
  );
  const [widthText, setWidthText] = useState<string>(
    initialListing ? String(initialListing.dimensions.width) : "",
  );
  const [heightText, setHeightText] = useState<string>(
    initialListing ? String(initialListing.dimensions.height) : "",
  );
  const [depthText, setDepthText] = useState<string>(
    initialListing ? String(initialListing.dimensions.depth) : "",
  );
  const [unit, setUnit] = useState<DimensionUnit>(initialListing?.dimensions.unit ?? "IN");
  const [weightKgText, setWeightKgText] = useState<string>(
    initialListing?.dimensions.weightKg !== undefined
      ? String(initialListing.dimensions.weightKg)
      : "",
  );
  const [mediaUrlsText, setMediaUrlsText] = useState<string>(
    initialListing ? initialListing.mediaUrls.join("\n") : "",
  );
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(initialListing?.syncStatus ?? "DRAFT");
  const [submitErrors, setSubmitErrors] = useState<readonly ValidationFieldError[]>([]);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  const syncStatusOptions = useMemo(
    () => getAllowedSyncStatusOptions(mode, initialListing?.syncStatus),
    [mode, initialListing?.syncStatus],
  );

  const parsedMediaUrls = useMemo(() => parseMediaUrlsText(mediaUrlsText), [mediaUrlsText]);

  const { candidateListing, previewListing } = useMemo(() => {
    const parsedPrice = parseFiniteNumber(priceText);
    const parsedWidth = parseFiniteNumber(widthText);
    const parsedHeight = parseFiniteNumber(heightText);
    const parsedDepth = parseFiniteNumber(depthText);
    const trimmedWeight = weightKgText.trim();
    const parsedWeight = trimmedWeight.length > 0 ? Number(trimmedWeight) : undefined;
    const normalizedCurrency = currency.trim().toUpperCase();

    const candidate: Listing = {
      id: initialListing?.id ?? PREVIEW_FALLBACK_ID,
      sku: sku.trim(),
      title: title.trim(),
      description: description.trim(),
      price: Number.isFinite(parsedPrice) ? parsedPrice : 0,
      currency: normalizedCurrency,
      dimensions: {
        width: Number.isFinite(parsedWidth) ? parsedWidth : 0,
        height: Number.isFinite(parsedHeight) ? parsedHeight : 0,
        depth: Number.isFinite(parsedDepth) ? parsedDepth : 0,
        unit,
        ...(parsedWeight !== undefined ? { weightKg: parsedWeight } : {}),
      },
      conditionGrade,
      periodEra: periodEra.trim(),
      mediaUrls: parsedMediaUrls,
      syncStatus,
      wixProductId: initialListing?.wixProductId ?? null,
      lastSyncedAt: initialListing?.lastSyncedAt ?? null,
    };

    const preview: Listing = {
      ...candidate,
      sku: candidate.sku || "SKU-PENDING",
      title: candidate.title || "Untitled Salvage Piece",
      periodEra: candidate.periodEra || "Era Pending",
      price: Number.isFinite(parsedPrice) && parsedPrice > 0 ? parsedPrice : 0,
      currency: /^[A-Z]{3}$/.test(normalizedCurrency) ? normalizedCurrency : "USD",
      dimensions: {
        width: Number.isFinite(parsedWidth) && parsedWidth > 0 ? parsedWidth : 0,
        height: Number.isFinite(parsedHeight) && parsedHeight > 0 ? parsedHeight : 0,
        depth: Number.isFinite(parsedDepth) && parsedDepth > 0 ? parsedDepth : 0,
        unit,
        ...(parsedWeight !== undefined && Number.isFinite(parsedWeight) && parsedWeight > 0
          ? { weightKg: parsedWeight }
          : {}),
      },
      mediaUrls: parsedMediaUrls.filter((url) => /^https?:\/\//i.test(url)),
    };

    return { candidateListing: candidate, previewListing: preview };
  }, [
    initialListing,
    sku,
    title,
    description,
    priceText,
    currency,
    periodEra,
    conditionGrade,
    widthText,
    heightText,
    depthText,
    unit,
    weightKgText,
    parsedMediaUrls,
    syncStatus,
  ]);

  const wixReadiness = useMemo(() => validateForWixSync(candidateListing), [candidateListing]);
  const wixReadinessErrors = wixReadiness.valid ? [] : wixReadiness.errors;

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setSubmitErrors([]);

    const trimmedWeight = weightKgText.trim();
    const rawDimensions: Record<string, unknown> = {
      width: parseFiniteNumber(widthText),
      height: parseFiniteNumber(heightText),
      depth: parseFiniteNumber(depthText),
      unit,
    };
    if (trimmedWeight.length > 0) {
      rawDimensions.weightKg = Number(trimmedWeight);
    }

    const rawPayload = {
      sku: sku.trim(),
      title: title.trim(),
      description: description.trim(),
      price: parseFiniteNumber(priceText),
      currency: currency.trim().toUpperCase(),
      periodEra: periodEra.trim(),
      conditionGrade,
      dimensions: rawDimensions,
      mediaUrls: parsedMediaUrls,
      syncStatus,
    };

    const parsed =
      mode === "create"
        ? CreateListingInputSchema.safeParse(rawPayload)
        : UpdateListingInputSchema.safeParse(rawPayload);

    if (!parsed.success) {
      setSubmitErrors(formatZodErrors(parsed.error));
      return;
    }

    if (mode === "edit" && !initialListing) {
      setSubmitErrors([
        {
          field: "form",
          message: "Missing target listing for edit.",
          code: "MISSING_LISTING",
        },
      ]);
      return;
    }

    setIsSubmitting(true);
    try {
      const endpoint =
        mode === "create" ? "/api/listings" : `/api/listings/${initialListing?.id ?? ""}`;
      const method = mode === "create" ? "POST" : "PATCH";

      const response = await fetch(endpoint, {
        method,
        headers: {
          "content-type": "application/json",
        },
        body: JSON.stringify(parsed.data),
      });

      const body = (await response.json().catch(() => null)) as {
        listing?: Listing;
        error?: string;
        code?: string;
        errors?: ValidationFieldError[];
      } | null;

      if (!response.ok || !body?.listing) {
        if (Array.isArray(body?.errors) && body.errors.length > 0) {
          setSubmitErrors(body.errors);
        } else {
          const fallbackField =
            body?.code === "DUPLICATE_SKU"
              ? "sku"
              : body?.code === "INVALID_SYNC_TRANSITION"
                ? "syncStatus"
                : "form";
          setSubmitErrors([
            {
              field: fallbackField,
              message: body?.error ?? `Failed to save listing (HTTP ${response.status})`,
              code: body?.code ?? `HTTP_${response.status}`,
            },
          ]);
        }
        return;
      }

      await onSaved(body.listing);
    } catch (error) {
      setSubmitErrors([
        {
          field: "form",
          message: error instanceof Error ? error.message : "Network error while saving listing.",
          code: "NETWORK_ERROR",
        },
      ]);
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <section className="dp-editor-card" aria-label="Listing editor and live preview">
      <div className="dp-editor-header">
        <h2 className="dp-editor-title">
          {mode === "create" ? "New Staged Listing" : `Edit Listing — ${initialListing?.sku ?? ""}`}
        </h2>
        <button
          type="button"
          className="dp-btn dp-btn-secondary dp-btn-sm"
          data-testid="cancel-editor-button"
          onClick={onCancel}
        >
          Cancel
        </button>
      </div>

      <div className="dp-editor-grid">
        <form className="dp-form" onSubmit={(event) => void handleSubmit(event)} noValidate>
          <div className="dp-field-row">
            <div className="dp-field">
              <label className="dp-label" htmlFor="dp-input-sku">
                SKU
              </label>
              <input
                id="dp-input-sku"
                type="text"
                className="dp-input dp-mono"
                data-testid="input-sku"
                value={sku}
                onChange={(event) => setSku(event.target.value)}
                placeholder="SLV-MANTEL-1895"
              />
            </div>

            <div className="dp-field">
              <label className="dp-label" htmlFor="dp-input-sync-status">
                Sync Status
              </label>
              <select
                id="dp-input-sync-status"
                className="dp-select"
                data-testid="input-sync-status"
                value={syncStatus}
                onChange={(event) => setSyncStatus(event.target.value as SyncStatus)}
              >
                {syncStatusOptions.map((statusOption) => (
                  <option key={statusOption} value={statusOption}>
                    {SYNC_STATUS_LABELS[statusOption]} ({statusOption})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="dp-field">
            <label className="dp-label" htmlFor="dp-input-title">
              Title
            </label>
            <input
              id="dp-input-title"
              type="text"
              className="dp-input"
              data-testid="input-title"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="1895 Carved Quarter-Sawn Oak Fireplace Mantel"
            />
          </div>

          <div className="dp-field">
            <label className="dp-label" htmlFor="dp-input-description">
              Description
            </label>
            <textarea
              id="dp-input-description"
              className="dp-textarea"
              data-testid="input-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Describe provenance, joinery, patina, and restoration notes..."
            />
          </div>

          <div className="dp-field-row">
            <div className="dp-field">
              <label className="dp-label" htmlFor="dp-input-price">
                Price
              </label>
              <input
                id="dp-input-price"
                type="number"
                step="0.01"
                min="0"
                className="dp-input"
                data-testid="input-price"
                value={priceText}
                onChange={(event) => setPriceText(event.target.value)}
                placeholder="1450.00"
              />
            </div>

            <div className="dp-field">
              <label className="dp-label" htmlFor="dp-input-currency">
                Currency (ISO-4217)
              </label>
              <input
                id="dp-input-currency"
                type="text"
                maxLength={3}
                className="dp-input dp-mono"
                data-testid="input-currency"
                value={currency}
                onChange={(event) => setCurrency(event.target.value)}
                placeholder="USD"
              />
            </div>
          </div>

          <div className="dp-field-row">
            <div className="dp-field">
              <label className="dp-label" htmlFor="dp-input-period-era">
                Period / Era
              </label>
              <input
                id="dp-input-period-era"
                type="text"
                className="dp-input"
                data-testid="input-period-era"
                value={periodEra}
                onChange={(event) => setPeriodEra(event.target.value)}
                placeholder="Victorian c. 1895"
              />
            </div>

            <div className="dp-field">
              <label className="dp-label" htmlFor="dp-input-condition-grade">
                Condition Grade
              </label>
              <select
                id="dp-input-condition-grade"
                className="dp-select"
                data-testid="input-condition-grade"
                value={conditionGrade}
                onChange={(event) => setConditionGrade(event.target.value as ConditionGrade)}
              >
                {ConditionGradeSchema.options.map((grade) => (
                  <option key={grade} value={grade}>
                    {CONDITION_GRADE_LABELS[grade]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="dp-dimensions-row">
            <div className="dp-field">
              <label className="dp-label" htmlFor="dp-input-width">
                Width
              </label>
              <input
                id="dp-input-width"
                type="number"
                step="0.01"
                min="0"
                className="dp-input"
                data-testid="input-width"
                value={widthText}
                onChange={(event) => setWidthText(event.target.value)}
              />
            </div>

            <div className="dp-field">
              <label className="dp-label" htmlFor="dp-input-height">
                Height
              </label>
              <input
                id="dp-input-height"
                type="number"
                step="0.01"
                min="0"
                className="dp-input"
                data-testid="input-height"
                value={heightText}
                onChange={(event) => setHeightText(event.target.value)}
              />
            </div>

            <div className="dp-field">
              <label className="dp-label" htmlFor="dp-input-depth">
                Depth
              </label>
              <input
                id="dp-input-depth"
                type="number"
                step="0.01"
                min="0"
                className="dp-input"
                data-testid="input-depth"
                value={depthText}
                onChange={(event) => setDepthText(event.target.value)}
              />
            </div>

            <div className="dp-field">
              <label className="dp-label" htmlFor="dp-input-unit">
                Unit
              </label>
              <select
                id="dp-input-unit"
                className="dp-select"
                data-testid="input-unit"
                value={unit}
                onChange={(event) => setUnit(event.target.value as DimensionUnit)}
              >
                {DimensionUnitSchema.options.map((dimUnit) => (
                  <option key={dimUnit} value={dimUnit}>
                    {dimUnit}
                  </option>
                ))}
              </select>
            </div>

            <div className="dp-field">
              <label className="dp-label" htmlFor="dp-input-weight-kg">
                Weight (kg)
              </label>
              <input
                id="dp-input-weight-kg"
                type="number"
                step="0.1"
                min="0"
                className="dp-input"
                data-testid="input-weight-kg"
                value={weightKgText}
                onChange={(event) => setWeightKgText(event.target.value)}
                placeholder="Optional"
              />
            </div>
          </div>

          <div className="dp-field">
            <label className="dp-label" htmlFor="dp-input-media-urls">
              Media URLs (one HTTP/HTTPS URL per line)
            </label>
            <textarea
              id="dp-input-media-urls"
              className="dp-textarea dp-mono"
              data-testid="input-media-urls"
              value={mediaUrlsText}
              onChange={(event) => setMediaUrlsText(event.target.value)}
              placeholder="https://images.example.com/salvage/mantel-front.jpg"
            />
            <p className="dp-help-text">
              At least one valid HTTP/HTTPS image URL is required before syncing to Wix.
            </p>
          </div>

          <ValidationAlertList errors={submitErrors} title="Save Errors" />

          <div className="dp-form-footer">
            <button
              type="submit"
              className="dp-btn dp-btn-primary"
              data-testid="save-listing-button"
              disabled={isSubmitting}
            >
              {isSubmitting ? "Saving..." : mode === "create" ? "Create Listing" : "Save Changes"}
            </button>
            <button
              type="button"
              className="dp-btn dp-btn-secondary"
              onClick={onCancel}
              disabled={isSubmitting}
            >
              Cancel
            </button>
          </div>
        </form>

        <aside className="dp-preview-pane" aria-label="Live listing card preview">
          <h3 className="dp-preview-heading">Live Storefront Card Preview</h3>
          <ListingCard listing={previewListing} />
          {wixReadiness.valid ? (
            <div className="dp-readiness-ok" data-testid="wix-readiness-ok">
              Wix Sync Ready — all required storefront fields pass preflight validation.
            </div>
          ) : (
            <ValidationAlertList errors={wixReadinessErrors} title="Wix Sync Readiness" />
          )}
        </aside>
      </div>
    </section>
  );
}
