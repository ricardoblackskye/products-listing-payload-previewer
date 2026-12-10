import {
  WixCatalogVersionResponseSchema,
  WixV1InventoryUpdateResponseSchema,
  WixV1ProductResponseSchema,
  WixV3ProductWithInventoryResponseSchema,
  skuToWixHandle,
  type WixCatalogMode,
  type WixCatalogVersionResponse,
  type WixV1CreateProductRequest,
  type WixV1InventoryUpdateRequest,
  type WixV1InventoryUpdateResponse,
  type WixV1ProductResponse,
  type WixV3CreateProductWithInventoryRequest,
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
