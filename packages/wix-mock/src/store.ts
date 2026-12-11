import {
  WixCatalogVersionResponseSchema,
  WixV1InventoryUpdateResponseSchema,
  WixV1ProductResponseSchema,
  WixV3HandleSchema,
  WixV3ProductWithInventoryResponseSchema,
  skuToWixHandle,
  type WixCatalogMode,
  type WixCatalogVersionResponse,
  type WixV1CreateProductRequest,
  type WixV1InventoryUpdateRequest,
  type WixV1InventoryUpdateResponse,
  type WixV1ProductResponse,
  type WixV3CreateProductWithInventoryRequest,
  type WixV3Handle,
  type WixV3ProductWithInventoryResponse,
} from "@salvage/types";

export interface WixMockStoreOptions {
  readonly mode?: WixCatalogMode;
  readonly throttle429Count?: number;
  readonly retryAfterSeconds?: number;
  readonly expectedApiKey?: string | null;
  readonly expectedSiteId?: string | null;
  readonly expectedAccountId?: string | null;
}

export interface WixMockAdminConfigPatch {
  readonly mode?: WixCatalogMode;
  readonly throttle429Count?: number;
  readonly retryAfterSeconds?: number;
  readonly expectedApiKey?: string | null;
  readonly expectedSiteId?: string | null;
  readonly expectedAccountId?: string | null;
}

export interface StoredWixProduct {
  readonly id: string;
  readonly catalogVersion: WixCatalogMode;
  readonly name: string;
  readonly handle: string;
  readonly sku: string;
  readonly description: string;
  readonly price: number;
  readonly currency: string;
  readonly visible: boolean;
  readonly updatedAt: string;
}

export interface StoredWixInventory {
  readonly id: string;
  readonly productId: string;
  readonly trackQuantity: boolean;
  readonly quantity: number;
  readonly inStock: boolean;
}

export interface WixMockLiveV3InventoryInput {
  readonly trackQuantity?: boolean;
  readonly quantity?: number;
  readonly inStock?: boolean;
}

export interface WixMockLiveV3ProductRequest {
  readonly product: {
    readonly name: string;
    readonly productType: "PHYSICAL";
    readonly slug?: string;
    readonly description?: string;
    readonly visible?: boolean;
    readonly variantsInfo: {
      readonly variants: readonly [
        {
          readonly sku: string;
          readonly price: {
            readonly actualPrice: {
              readonly amount: string;
              readonly currency?: string;
            };
          };
          readonly inventoryItem?: WixMockLiveV3InventoryInput;
        },
        ...Array<{
          readonly sku: string;
          readonly price: {
            readonly actualPrice: {
              readonly amount: string;
              readonly currency?: string;
            };
          };
          readonly inventoryItem?: WixMockLiveV3InventoryInput;
        }>,
      ];
    };
    readonly media?: {
      readonly itemsInfo?: {
        readonly items?: ReadonlyArray<{ readonly url: string; readonly altText?: string }>;
      };
    };
  };
}

export interface WixMockLiveV3Product {
  readonly id: string;
  readonly name: string;
  readonly slug: WixV3Handle;
  readonly visible: boolean;
  readonly updatedDate: string;
  readonly variantsInfo: {
    readonly variants: readonly [
      {
        readonly id: string;
        readonly sku: string;
        readonly price: {
          readonly actualPrice: {
            readonly amount: string;
          };
        };
        readonly inventoryItem: {
          readonly id: string;
          readonly productId: string;
          readonly trackQuantity: boolean;
          readonly quantity: number;
          readonly inStock: boolean;
        };
      },
    ];
  };
}

export interface WixMockLiveV3ProductResponse {
  readonly product: WixMockLiveV3Product;
}

export interface WixMockLiveV3QueryResponse {
  readonly products: readonly WixMockLiveV3Product[];
}

export interface WixMockLiveV1QueryResponse {
  readonly products: readonly WixV1ProductResponse["product"][];
}

export interface WixMockStateSnapshot {
  readonly mode: WixCatalogMode;
  readonly remaining429Count: number;
  readonly retryAfterSeconds: number;
  readonly requestCount: number;
  readonly products: readonly StoredWixProduct[];
  readonly inventoryItems: readonly StoredWixInventory[];
}

export class WixMockStore {
  private mode: WixCatalogMode;
  private remaining429Count: number;
  private retryAfterSeconds: number;
  private expectedApiKey: string | null;
  private expectedSiteId: string | null;
  private expectedAccountId: string | null;
  private requestCount = 0;
  private sequence = 0;

  private readonly productsById = new Map<string, StoredWixProduct>();
  private readonly productIdByHandle = new Map<string, string>();
  private readonly productIdBySku = new Map<string, string>();
  private readonly inventoryByProductId = new Map<string, StoredWixInventory>();

  constructor(options: WixMockStoreOptions = {}) {
    this.mode = options.mode ?? "V3";
    this.remaining429Count = Math.max(0, options.throttle429Count ?? 0);
    this.retryAfterSeconds = Math.max(1, options.retryAfterSeconds ?? 1);
    this.expectedApiKey = options.expectedApiKey ?? null;
    this.expectedSiteId = options.expectedSiteId ?? null;
    this.expectedAccountId = options.expectedAccountId ?? null;
  }

  getMode(): WixCatalogMode {
    return this.mode;
  }

  getCatalogVersion(): WixCatalogVersionResponse {
    return WixCatalogVersionResponseSchema.parse({
      catalogVersion: this.mode === "V3" ? "V3_CATALOG" : "V1_CATALOG",
    });
  }

  getExpectedAuth(): {
    readonly apiKey: string | null;
    readonly siteId: string | null;
    readonly accountId: string | null;
  } {
    return {
      apiKey: this.expectedApiKey,
      siteId: this.expectedSiteId,
      accountId: this.expectedAccountId,
    };
  }

  configure(patch: WixMockAdminConfigPatch): WixMockStateSnapshot {
    if (patch.mode !== undefined) {
      this.mode = patch.mode;
    }
    if (patch.throttle429Count !== undefined) {
      this.remaining429Count = Math.max(0, patch.throttle429Count);
    }
    if (patch.retryAfterSeconds !== undefined) {
      this.retryAfterSeconds = Math.max(1, patch.retryAfterSeconds);
    }
    if (patch.expectedApiKey !== undefined) {
      this.expectedApiKey = patch.expectedApiKey;
    }
    if (patch.expectedSiteId !== undefined) {
      this.expectedSiteId = patch.expectedSiteId;
    }
    if (patch.expectedAccountId !== undefined) {
      this.expectedAccountId = patch.expectedAccountId;
    }
    return this.getState();
  }

  reset(): WixMockStateSnapshot {
    this.productsById.clear();
    this.productIdByHandle.clear();
    this.productIdBySku.clear();
    this.inventoryByProductId.clear();
    this.remaining429Count = 0;
    this.requestCount = 0;
    this.sequence = 0;
    return this.getState();
  }

  recordRequest(): void {
    this.requestCount += 1;
  }

  consumeThrottle429(): { readonly throttled: boolean; readonly retryAfterSeconds: number } {
    if (this.remaining429Count > 0) {
      this.remaining429Count -= 1;
      return { throttled: true, retryAfterSeconds: this.retryAfterSeconds };
    }
    return { throttled: false, retryAfterSeconds: this.retryAfterSeconds };
  }

  private nextId(prefix: string): string {
    this.sequence += 1;
    return `${prefix}-${String(this.sequence).padStart(4, "0")}`;
  }

  upsertV3ProductWithInventory(request: WixV3CreateProductWithInventoryRequest): {
    readonly created: boolean;
    readonly response: WixV3ProductWithInventoryResponse;
  } {
    const existingId = this.productIdByHandle.get(request.product.handle);
    const existingProduct = existingId ? this.productsById.get(existingId) : undefined;
    const productId = existingId ?? this.nextId("wix-v3-prod");
    const existingInventory = existingId ? this.inventoryByProductId.get(existingId) : undefined;
    const inventoryId = existingInventory?.id ?? this.nextId("wix-v3-inv");
    const now = new Date().toISOString();

    const storedProduct: StoredWixProduct = {
      id: productId,
      catalogVersion: "V3",
      name: request.product.name,
      handle: request.product.handle,
      sku: request.product.sku,
      description: request.product.description,
      price: Number(request.product.price.amount),
      currency: request.product.price.currency,
      visible: request.product.visible,
      updatedAt: now,
    };

    const storedInventory: StoredWixInventory = {
      id: inventoryId,
      productId,
      trackQuantity: request.inventory.trackQuantity,
      quantity: request.inventory.quantity,
      inStock: request.inventory.inStock,
    };

    if (existingProduct && existingProduct.sku !== storedProduct.sku) {
      this.productIdBySku.delete(existingProduct.sku);
    }

    this.productsById.set(productId, storedProduct);
    this.productIdByHandle.set(storedProduct.handle, productId);
    this.productIdBySku.set(storedProduct.sku, productId);
    this.inventoryByProductId.set(productId, storedInventory);

    return {
      created: existingId === undefined,
      response: this.toV3Response(storedProduct, storedInventory),
    };
  }

  getV3ProductByHandle(handle: string): WixV3ProductWithInventoryResponse | null {
    const productId = this.productIdByHandle.get(handle);
    if (!productId) {
      return null;
    }
    const product = this.productsById.get(productId);
    const inventory = this.inventoryByProductId.get(productId);
    if (!product || !inventory) {
      return null;
    }
    return this.toV3Response(product, inventory);
  }

  updateV3ProductByHandle(
    handle: string,
    request: WixV3CreateProductWithInventoryRequest,
  ): WixV3ProductWithInventoryResponse | null {
    const existingId = this.productIdByHandle.get(handle);
    if (!existingId) {
      return null;
    }

    const updated = this.upsertV3ProductWithInventory({
      ...request,
      product: { ...request.product, handle },
    });
    return updated.response;
  }

  upsertLiveV3ProductWithInventory(request: WixMockLiveV3ProductRequest): {
    readonly created: boolean;
    readonly response: WixMockLiveV3ProductResponse;
  } {
    const primaryVariant = request.product.variantsInfo.variants[0];
    const resolvedHandle = this.resolveLiveV3Handle(request.product.slug, primaryVariant.sku);
    const existingId =
      this.productIdByHandle.get(resolvedHandle) ?? this.productIdBySku.get(primaryVariant.sku);
    const existingProduct = existingId ? this.productsById.get(existingId) : undefined;
    const productId = existingId ?? this.nextId("wix-v3-prod");

    const saved = this.saveLiveV3Product(productId, resolvedHandle, request, existingProduct);
    return {
      created: existingId === undefined,
      response: { product: saved },
    };
  }

  updateLiveV3Product(
    productId: string,
    request: WixMockLiveV3ProductRequest,
  ): WixMockLiveV3ProductResponse | null {
    const existing = this.productsById.get(productId);
    if (!existing) {
      return null;
    }

    const primaryVariant = request.product.variantsInfo.variants[0];
    const resolvedHandle = this.resolveLiveV3Handle(
      request.product.slug ?? existing.handle,
      primaryVariant.sku,
    );
    const saved = this.saveLiveV3Product(productId, resolvedHandle, request, existing);
    return { product: saved };
  }

  queryLiveV3Products(filter?: {
    readonly slug?: string;
    readonly sku?: string;
    readonly limit?: number;
  }): WixMockLiveV3QueryResponse {
    const candidates: StoredWixProduct[] = [];

    if (filter?.slug) {
      const productId = this.productIdByHandle.get(filter.slug);
      const product = productId ? this.productsById.get(productId) : undefined;
      if (product) {
        candidates.push(product);
      }
    } else if (filter?.sku) {
      const productId = this.productIdBySku.get(filter.sku);
      const product = productId ? this.productsById.get(productId) : undefined;
      if (product) {
        candidates.push(product);
      }
    } else {
      candidates.push(...this.productsById.values());
    }

    const products: WixMockLiveV3Product[] = [];
    for (const product of candidates) {
      if (product.catalogVersion !== "V3") {
        continue;
      }
      if (filter?.slug && product.handle !== filter.slug) {
        continue;
      }
      if (filter?.sku && product.sku !== filter.sku) {
        continue;
      }
      const inventory = this.inventoryByProductId.get(product.id);
      if (!inventory) {
        continue;
      }
      products.push(this.toLiveV3Product(product, inventory));
      if (filter?.limit !== undefined && products.length >= filter.limit) {
        break;
      }
    }

    return { products };
  }

  createOrUpdateV1Product(request: WixV1CreateProductRequest): {
    readonly created: boolean;
    readonly response: WixV1ProductResponse;
  } {
    const existingId = this.productIdBySku.get(request.product.sku);
    const productId = existingId ?? this.nextId("wix-v1-prod");
    const now = new Date().toISOString();

    const storedProduct: StoredWixProduct = {
      id: productId,
      catalogVersion: "V1",
      name: request.product.name,
      handle: skuToWixHandle(request.product.sku),
      sku: request.product.sku,
      description: request.product.description,
      price: request.product.priceData.price,
      currency: request.product.priceData.currency,
      visible: request.product.visible,
      updatedAt: now,
    };

    this.productsById.set(productId, storedProduct);
    this.productIdBySku.set(storedProduct.sku, productId);
    this.productIdByHandle.set(storedProduct.handle, productId);

    return {
      created: existingId === undefined,
      response: this.toV1ProductResponse(storedProduct),
    };
  }

  getV1ProductBySku(sku: string): WixV1ProductResponse | null {
    const productId = this.productIdBySku.get(sku);
    if (!productId) {
      return null;
    }
    const product = this.productsById.get(productId);
    return product ? this.toV1ProductResponse(product) : null;
  }

  queryV1Products(filter?: {
    readonly sku?: string;
    readonly limit?: number;
  }): WixMockLiveV1QueryResponse {
    const candidates: StoredWixProduct[] = [];

    if (filter?.sku) {
      const productId = this.productIdBySku.get(filter.sku);
      const product = productId ? this.productsById.get(productId) : undefined;
      if (product) {
        candidates.push(product);
      }
    } else {
      candidates.push(...this.productsById.values());
    }

    const products: WixV1ProductResponse["product"][] = [];
    for (const product of candidates) {
      if (product.catalogVersion !== "V1") {
        continue;
      }
      if (filter?.sku && product.sku !== filter.sku) {
        continue;
      }
      products.push(this.toV1ProductResponse(product).product);
      if (filter?.limit !== undefined && products.length >= filter.limit) {
        break;
      }
    }

    return { products };
  }

  updateV1Product(
    productId: string,
    request: WixV1CreateProductRequest,
  ): WixV1ProductResponse | null {
    const existing = this.productsById.get(productId);
    if (!existing) {
      return null;
    }

    const now = new Date().toISOString();
    const updatedProduct: StoredWixProduct = {
      id: productId,
      catalogVersion: "V1",
      name: request.product.name,
      handle: skuToWixHandle(request.product.sku),
      sku: request.product.sku,
      description: request.product.description,
      price: request.product.priceData.price,
      currency: request.product.priceData.currency,
      visible: request.product.visible,
      updatedAt: now,
    };

    if (existing.sku !== updatedProduct.sku) {
      this.productIdBySku.delete(existing.sku);
    }
    if (existing.handle !== updatedProduct.handle) {
      this.productIdByHandle.delete(existing.handle);
    }

    this.productsById.set(productId, updatedProduct);
    this.productIdBySku.set(updatedProduct.sku, productId);
    this.productIdByHandle.set(updatedProduct.handle, productId);

    return this.toV1ProductResponse(updatedProduct);
  }

  updateV1Inventory(
    productId: string,
    request: WixV1InventoryUpdateRequest,
  ): WixV1InventoryUpdateResponse | null {
    if (!this.productsById.has(productId)) {
      return null;
    }

    const existing = this.inventoryByProductId.get(productId);
    const inventoryId = existing?.id ?? this.nextId("wix-v1-inv");
    const storedInventory: StoredWixInventory = {
      id: inventoryId,
      productId,
      trackQuantity: request.inventoryItem.trackQuantity,
      quantity: request.inventoryItem.quantity,
      inStock: request.inventoryItem.inStock,
    };

    this.inventoryByProductId.set(productId, storedInventory);

    return WixV1InventoryUpdateResponseSchema.parse({
      inventoryItem: storedInventory,
    });
  }

  getState(): WixMockStateSnapshot {
    return {
      mode: this.mode,
      remaining429Count: this.remaining429Count,
      retryAfterSeconds: this.retryAfterSeconds,
      requestCount: this.requestCount,
      products: [...this.productsById.values()],
      inventoryItems: [...this.inventoryByProductId.values()],
    };
  }

  private resolveLiveV3Handle(slug: string | undefined, sku: string): WixV3Handle {
    if (slug !== undefined) {
      const parsedSlug = WixV3HandleSchema.safeParse(slug);
      if (parsedSlug.success) {
        return parsedSlug.data;
      }
    }
    return skuToWixHandle(sku);
  }

  private saveLiveV3Product(
    productId: string,
    handle: WixV3Handle,
    request: WixMockLiveV3ProductRequest,
    existingProduct?: StoredWixProduct,
  ): WixMockLiveV3Product {
    const primaryVariant = request.product.variantsInfo.variants[0];
    const existingInventory = this.inventoryByProductId.get(productId);
    const inventoryId = existingInventory?.id ?? this.nextId("wix-v3-inv");
    const now = new Date().toISOString();

    const storedProduct: StoredWixProduct = {
      id: productId,
      catalogVersion: "V3",
      name: request.product.name.trim(),
      handle,
      sku: primaryVariant.sku.trim(),
      description: (request.product.description ?? existingProduct?.description ?? "").trim(),
      price: Number(primaryVariant.price.actualPrice.amount),
      currency:
        primaryVariant.price.actualPrice.currency?.trim() ?? existingProduct?.currency ?? "USD",
      visible: request.product.visible ?? existingProduct?.visible ?? true,
      updatedAt: now,
    };

    const incomingInv = primaryVariant.inventoryItem;
    const quantity = incomingInv?.quantity ?? existingInventory?.quantity ?? 1;
    const trackQuantity = incomingInv?.trackQuantity ?? existingInventory?.trackQuantity ?? true;
    const inStock = incomingInv?.inStock ?? quantity > 0;

    const storedInventory: StoredWixInventory = {
      id: inventoryId,
      productId,
      trackQuantity,
      quantity,
      inStock,
    };

    if (existingProduct && existingProduct.sku !== storedProduct.sku) {
      this.productIdBySku.delete(existingProduct.sku);
    }
    if (existingProduct && existingProduct.handle !== storedProduct.handle) {
      this.productIdByHandle.delete(existingProduct.handle);
    }

    this.productsById.set(productId, storedProduct);
    this.productIdByHandle.set(storedProduct.handle, productId);
    this.productIdBySku.set(storedProduct.sku, productId);
    this.inventoryByProductId.set(productId, storedInventory);

    return this.toLiveV3Product(storedProduct, storedInventory);
  }

  private toLiveV3Product(
    product: StoredWixProduct,
    inventory: StoredWixInventory,
  ): WixMockLiveV3Product {
    return {
      id: product.id,
      name: product.name,
      slug: WixV3HandleSchema.parse(product.handle),
      visible: product.visible,
      updatedDate: product.updatedAt,
      variantsInfo: {
        variants: [
          {
            id: `${product.id}-var-1`,
            sku: product.sku,
            price: {
              actualPrice: {
                amount: product.price.toFixed(2),
              },
            },
            inventoryItem: {
              id: inventory.id,
              productId: product.id,
              trackQuantity: inventory.trackQuantity,
              quantity: inventory.quantity,
              inStock: inventory.inStock,
            },
          },
        ],
      },
    };
  }

  private toV1ProductResponse(product: StoredWixProduct): WixV1ProductResponse {
    return WixV1ProductResponseSchema.parse({
      product: {
        id: product.id,
        name: product.name,
        sku: product.sku,
        priceData: {
          price: product.price,
          currency: product.currency,
        },
        visible: product.visible,
        lastUpdated: product.updatedAt,
      },
    });
  }

  private toV3Response(
    product: StoredWixProduct,
    inventory: StoredWixInventory,
  ): WixV3ProductWithInventoryResponse {
    return WixV3ProductWithInventoryResponseSchema.parse({
      product: {
        id: product.id,
        name: product.name,
        handle: product.handle,
        sku: product.sku,
        visible: product.visible,
        updatedDate: product.updatedAt,
      },
      inventory,
    });
  }
}
