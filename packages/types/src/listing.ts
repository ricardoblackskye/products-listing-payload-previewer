import { z } from "zod";

export const SyncStatusSchema = z.enum(["DRAFT", "READY", "SYNCING", "SYNCED", "FAILED"]);
export type SyncStatus = z.infer<typeof SyncStatusSchema>;

export const ConditionGradeSchema = z.enum([
  "EXCELLENT",
  "VERY_GOOD",
  "GOOD",
  "FAIR",
  "RESTORATION_REQUIRED",
]);
export type ConditionGrade = z.infer<typeof ConditionGradeSchema>;

export const CurrencyCodeSchema = z
  .string()
  .trim()
  .regex(/^[A-Z]{3}$/, "Currency must be a 3-letter uppercase ISO-4217 code");
export type CurrencyCode = z.infer<typeof CurrencyCodeSchema>;

export const DimensionUnitSchema = z.enum(["IN", "CM"]);
export type DimensionUnit = z.infer<typeof DimensionUnitSchema>;

export const DimensionsSchema = z.object({
  width: z.number().finite().positive("Width must be greater than 0"),
  height: z.number().finite().positive("Height must be greater than 0"),
  depth: z.number().finite().positive("Depth must be greater than 0"),
  unit: DimensionUnitSchema.default("IN"),
  weightKg: z.number().finite().positive("Weight must be greater than 0").optional(),
});
export type Dimensions = z.infer<typeof DimensionsSchema>;

export const SkuSchema = z
  .string()
  .trim()
  .min(3, "SKU must be at least 3 characters")
  .max(64, "SKU must be at most 64 characters")
  .regex(
    /^[A-Za-z0-9][A-Za-z0-9._-]*$/,
    "SKU must start with an alphanumeric character and contain only letters, numbers, '.', '_', or '-'",
  );

export const MediaUrlSchema = z.url({
  protocol: /^https?$/,
  message: "Media URL must be a valid HTTP or HTTPS URL",
});

const MediaUrlsSchema = z.array(MediaUrlSchema).max(20, "At most 20 media URLs are allowed");

export const ListingSchema = z.object({
  id: z.uuid("Listing id must be a valid UUID"),
  sku: SkuSchema,
  title: z.string().trim().min(1, "Title is required").max(160, "Title must be at most 160 chars"),
  description: z.string().trim().max(5000, "Description must be at most 5000 chars"),
  price: z
    .number()
    .finite()
    .positive("Price must be greater than 0")
    .max(1_000_000, "Price must not exceed 1,000,000"),
  currency: CurrencyCodeSchema,
  dimensions: DimensionsSchema,
  conditionGrade: ConditionGradeSchema,
  periodEra: z
    .string()
    .trim()
    .min(1, "Period/era is required")
    .max(100, "Period/era must be at most 100 chars"),
  mediaUrls: MediaUrlsSchema,
  syncStatus: SyncStatusSchema,
  wixProductId: z.string().trim().min(1).nullable(),
  lastSyncedAt: z.iso.datetime().nullable(),
});
export type Listing = z.infer<typeof ListingSchema>;

const ListingInputBaseSchema = ListingSchema.omit({
  id: true,
  wixProductId: true,
  lastSyncedAt: true,
});

export const CreateListingInputSchema = ListingInputBaseSchema.extend({
  currency: CurrencyCodeSchema.default("USD"),
  mediaUrls: MediaUrlsSchema.default([]),
  syncStatus: SyncStatusSchema.default("DRAFT"),
});
export type CreateListingInput = z.infer<typeof CreateListingInputSchema>;

export const UpdateListingInputSchema = ListingInputBaseSchema.partial();
export type UpdateListingInput = z.infer<typeof UpdateListingInputSchema>;
