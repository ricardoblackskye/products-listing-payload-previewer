import { z } from "zod";
import { CurrencyCodeSchema, MediaUrlSchema, SkuSchema } from "./listing.js";

export const WixCatalogModeSchema = z.enum(["V1", "V3"]);
export type WixCatalogMode = z.infer<typeof WixCatalogModeSchema>;

export const WixCatalogVersionCodeSchema = z.enum(["V1_CATALOG", "V3_CATALOG"]);
export type WixCatalogVersionCode = z.infer<typeof WixCatalogVersionCodeSchema>;

export const WixCatalogVersionResponseSchema = z.object({
  catalogVersion: WixCatalogVersionCodeSchema,
});
export type WixCatalogVersionResponse = z.infer<typeof WixCatalogVersionResponseSchema>;

export const WixMediaItemSchema = z.object({
  url: MediaUrlSchema,
  altText: z.string().trim().max(255).optional(),
});
export type WixMediaItem = z.infer<typeof WixMediaItemSchema>;

const WixMediaSchema = z.object({
  items: z.array(WixMediaItemSchema).max(20),
});

export const WixV3HandleSchema = z
  .string()
  .trim()
  .min(1, "Handle is required")
  .max(100, "Handle must be at most 100 characters")
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Handle must be lowercase alphanumeric kebab-case");
export type WixV3Handle = z.infer<typeof WixV3HandleSchema>;

/** Normalizes a dealer SKU into a lowercase alphanumeric kebab-case Wix V3 handle. */
export function skuToWixHandle(sku: string): WixV3Handle {
  const normalized = sku
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 100)
    .replace(/-+$/, "");

  const parsed = WixV3HandleSchema.safeParse(normalized);
  if (!parsed.success) {
    throw new Error(`SKU "${sku}" cannot be normalized into a valid Wix V3 handle`);
  }

  return parsed.data;
}

const WixInventoryInputSchema = z.object({
  trackQuantity: z.boolean().default(true),
  quantity: z.int().nonnegative("Quantity must be 0 or greater"),
  inStock: z.boolean(),
});

const WixInventoryResponseSchema = z.object({
  id: z.string().trim().min(1),
  productId: z.string().trim().min(1),
  trackQuantity: z.boolean(),
  quantity: z.int().nonnegative(),
  inStock: z.boolean(),
});

// --- Wix Catalog V1 DTOs ---

export const WixV1PriceDataSchema = z.object({
  price: z.number().finite().positive("Price must be greater than 0"),
  currency: CurrencyCodeSchema,
});

export const WixV1CreateProductRequestSchema = z.object({
  product: z.object({
    name: z.string().trim().min(1).max(160),
    productType: z.literal("physical"),
    priceData: WixV1PriceDataSchema,
    description: z.string().trim().max(5000),
    sku: SkuSchema,
    visible: z.boolean().default(true),
    manageVariants: z.literal(false).default(false),
    media: WixMediaSchema.optional(),
  }),
});
export type WixV1CreateProductRequest = z.infer<typeof WixV1CreateProductRequestSchema>;

export const WixV1ProductResponseSchema = z.object({
  product: z.object({
    id: z.string().trim().min(1),
    name: z.string().trim().min(1),
    sku: SkuSchema,
    priceData: WixV1PriceDataSchema,
    visible: z.boolean(),
    lastUpdated: z.iso.datetime().optional(),
  }),
});
export type WixV1ProductResponse = z.infer<typeof WixV1ProductResponseSchema>;

export const WixV1InventoryUpdateRequestSchema = z.object({
  inventoryItem: WixInventoryInputSchema,
});
export type WixV1InventoryUpdateRequest = z.infer<typeof WixV1InventoryUpdateRequestSchema>;

export const WixV1InventoryUpdateResponseSchema = z.object({
  inventoryItem: WixInventoryResponseSchema,
});
export type WixV1InventoryUpdateResponse = z.infer<typeof WixV1InventoryUpdateResponseSchema>;

// --- Wix Catalog V3 DTOs ---

export const WixV3PriceSchema = z.object({
  amount: z
    .string()
    .trim()
    .regex(/^\d+(?:\.\d{1,2})?$/, "Price amount must be a decimal string with up to 2 decimals")
    .refine((value) => Number(value) > 0, "Price amount must be greater than 0"),
  currency: CurrencyCodeSchema,
});

export const WixV3InventoryInputSchema = WixInventoryInputSchema;
export type WixV3InventoryInput = z.infer<typeof WixV3InventoryInputSchema>;

export const WixV3CreateProductWithInventoryRequestSchema = z.object({
  product: z.object({
    name: z.string().trim().min(1).max(160),
    handle: WixV3HandleSchema,
    productType: z.literal("PHYSICAL"),
    description: z.string().trim().max(5000),
    sku: SkuSchema,
    price: WixV3PriceSchema,
    visible: z.boolean().default(true),
    media: WixMediaSchema.optional(),
  }),
  inventory: WixV3InventoryInputSchema,
});
export type WixV3CreateProductWithInventoryRequest = z.infer<
  typeof WixV3CreateProductWithInventoryRequestSchema
>;

export const WixV3ProductWithInventoryResponseSchema = z.object({
  product: z.object({
    id: z.string().trim().min(1),
    name: z.string().trim().min(1),
    handle: WixV3HandleSchema,
    sku: SkuSchema,
    visible: z.boolean(),
    updatedDate: z.iso.datetime().optional(),
  }),
  inventory: WixInventoryResponseSchema,
});
export type WixV3ProductWithInventoryResponse = z.infer<
  typeof WixV3ProductWithInventoryResponseSchema
>;

// --- Sync Audit Event DTO ---

export const SyncEventStatusSchema = z.enum(["SUCCESS", "FAILED"]);
export type SyncEventStatus = z.infer<typeof SyncEventStatusSchema>;

export const SyncEventSchema = z.object({
  id: z.uuid(),
  listingId: z.uuid(),
  catalogVersion: WixCatalogModeSchema,
  status: SyncEventStatusSchema,
  httpStatus: z.int().min(100).max(599).nullable(),
  retryCount: z.int().nonnegative(),
  errorMessage: z.string().nullable(),
  createdAt: z.iso.datetime(),
});
export type SyncEvent = z.infer<typeof SyncEventSchema>;
