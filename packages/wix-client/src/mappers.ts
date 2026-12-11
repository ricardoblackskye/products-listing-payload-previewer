import {
  WixV1CreateProductRequestSchema,
  WixV1InventoryUpdateRequestSchema,
  WixV3CreateProductWithInventoryRequestSchema,
  skuToWixHandle,
  type WixCatalogMode,
  type WixCatalogVersionCode,
  type WixMediaItem,
  type WixSyncReadyListing,
  type WixV1CreateProductRequest,
  type WixV1InventoryUpdateRequest,
  type WixV3CreateProductWithInventoryRequest,
  type WixV3Handle,
} from "@salvage/types";

export interface WixLiveV3ProductPayload {
  readonly product: {
    readonly name: string;
    readonly productType: "PHYSICAL";
    readonly slug: WixV3Handle;
    readonly description: string;
    readonly visible: boolean;
    readonly variantsInfo: {
      readonly variants: readonly [
        {
          readonly sku: string;
          readonly price: {
            readonly actualPrice: {
              readonly amount: string;
            };
          };
          readonly inventoryItem: {
            readonly trackQuantity: boolean;
            readonly quantity: number;
            readonly inStock: boolean;
          };
        },
      ];
    };
    readonly media: {
      readonly itemsInfo: {
        readonly items: readonly WixMediaItem[];
      };
    };
  };
}

export interface WixUpsertOptions {
  readonly quantity?: number;
  readonly visible?: boolean;
  readonly trackQuantity?: boolean;
}

function buildAltText(title: string, index: number): string {
  const suffix = ` (${index + 1})`;
  const trimmedTitle = title.trim();
  const maxTitleLength = Math.max(0, 255 - suffix.length);
  const clippedTitle = trimmedTitle.slice(0, maxTitleLength).trimEnd();
  return `${clippedTitle}${suffix}`.slice(0, 255).trim();
}

function buildMediaItems(listing: WixSyncReadyListing): WixMediaItem[] {
  return listing.mediaUrls.map((url, index) => ({
    url,
    altText: buildAltText(listing.title, index),
  }));
}

export function mapCatalogVersionCodeToMode(catalogVersion: WixCatalogVersionCode): WixCatalogMode {
  switch (catalogVersion) {
    case "V3_CATALOG":
      return "V3";
    case "V1_CATALOG":
      return "V1";
  }
}

export function mapListingToWixV3Payload(
  listing: WixSyncReadyListing,
  options?: WixUpsertOptions,
): WixV3CreateProductWithInventoryRequest {
  const quantity = options?.quantity ?? 1;
  const visible = options?.visible ?? true;
  const trackQuantity = options?.trackQuantity ?? true;

  return WixV3CreateProductWithInventoryRequestSchema.parse({
    product: {
      name: listing.title,
      handle: skuToWixHandle(listing.sku),
      productType: "PHYSICAL",
      description: listing.description,
      sku: listing.sku,
      price: {
        amount: listing.price.toFixed(2),
        currency: listing.currency,
      },
      visible,
      media: {
        items: buildMediaItems(listing),
      },
    },
    inventory: {
      trackQuantity,
      quantity,
      inStock: quantity > 0,
    },
  });
}

export function mapListingToLiveWixV3Payload(
  listing: WixSyncReadyListing,
  options?: WixUpsertOptions,
): WixLiveV3ProductPayload {
  const canonical = mapListingToWixV3Payload(listing, options);

  return {
    product: {
      name: canonical.product.name,
      productType: "PHYSICAL",
      slug: canonical.product.handle,
      description: canonical.product.description,
      visible: canonical.product.visible,
      variantsInfo: {
        variants: [
          {
            sku: canonical.product.sku,
            price: {
              actualPrice: {
                amount: canonical.product.price.amount,
              },
            },
            inventoryItem: {
              trackQuantity: canonical.inventory.trackQuantity,
              quantity: canonical.inventory.quantity,
              inStock: canonical.inventory.inStock,
            },
          },
        ],
      },
      media: {
        itemsInfo: {
          items: canonical.product.media?.items ?? buildMediaItems(listing),
        },
      },
    },
  };
}

export function mapListingToWixV1ProductPayload(
  listing: WixSyncReadyListing,
  options?: WixUpsertOptions,
): WixV1CreateProductRequest {
  return WixV1CreateProductRequestSchema.parse({
    product: {
      name: listing.title,
      productType: "physical",
      priceData: {
        price: listing.price,
        currency: listing.currency,
      },
      description: listing.description,
      sku: listing.sku,
      visible: options?.visible ?? true,
      manageVariants: false,
      media: {
        items: buildMediaItems(listing),
      },
    },
  });
}

export function mapListingToWixV1InventoryPayload(
  options?: WixUpsertOptions,
): WixV1InventoryUpdateRequest {
  const quantity = options?.quantity ?? 1;
  const trackQuantity = options?.trackQuantity ?? true;

  return WixV1InventoryUpdateRequestSchema.parse({
    inventoryItem: {
      trackQuantity,
      quantity,
      inStock: quantity > 0,
    },
  });
}
