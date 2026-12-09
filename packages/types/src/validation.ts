import { z } from "zod";
import { ListingSchema, MediaUrlSchema, type Listing } from "./listing.js";
import { skuToWixHandle } from "./wix.js";

export interface ValidationFieldError {
  readonly field: string;
  readonly message: string;
  readonly code: string;
}

export type ValidationResult<T> =
  | { readonly valid: true; readonly data: T; readonly errors: readonly [] }
  | { readonly valid: false; readonly errors: readonly ValidationFieldError[] };

export const WixSyncReadyListingSchema = ListingSchema.extend({
  title: z
    .string()
    .trim()
    .min(3, "Title must be at least 3 characters for Wix publishing")
    .max(160, "Title must be at most 160 chars"),
  description: z
    .string()
    .trim()
    .min(10, "Description must be at least 10 characters for Wix publishing")
    .max(5000, "Description must be at most 5000 chars"),
  mediaUrls: z
    .array(MediaUrlSchema)
    .min(1, "At least one media URL is required for Wix publishing")
    .max(20, "At most 20 media URLs are allowed"),
}).superRefine((listing, ctx) => {
  try {
    skuToWixHandle(listing.sku);
  } catch (error) {
    ctx.addIssue({
      code: "custom",
      path: ["sku"],
      message:
        error instanceof Error
          ? error.message
          : "SKU cannot be converted into a valid Wix V3 handle",
    });
  }
});
export type WixSyncReadyListing = z.infer<typeof WixSyncReadyListingSchema>;

export function formatZodErrors(error: z.ZodError): ValidationFieldError[] {
  return error.issues.map((issue) => ({
    field: issue.path.length > 0 ? issue.path.map(String).join(".") : "root",
    message: issue.message,
    code: issue.code,
  }));
}

function safeParseWithSchema<T>(schema: z.ZodType<T>, input: unknown): ValidationResult<T> {
  const parsed = schema.safeParse(input);
  if (parsed.success) {
    return { valid: true, data: parsed.data, errors: [] };
  }

  return { valid: false, errors: formatZodErrors(parsed.error) };
}

export function parseListing(input: unknown): Listing {
  return ListingSchema.parse(input);
}

export function safeParseListing(input: unknown): ValidationResult<Listing> {
  return safeParseWithSchema(ListingSchema, input);
}

export function validateForWixSync(input: unknown): ValidationResult<WixSyncReadyListing> {
  return safeParseWithSchema(WixSyncReadyListingSchema, input);
}
