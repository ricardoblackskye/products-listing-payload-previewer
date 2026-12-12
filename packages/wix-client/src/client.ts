import process from "node:process";
import {
  WixCatalogVersionResponseSchema,
  WixV1InventoryUpdateResponseSchema,
  WixV1ProductResponseSchema,
  WixV3HandleSchema,
  WixV3ProductWithInventoryResponseSchema,
  skuToWixHandle,
  validateForWixSync,
  type Listing,
  type WixCatalogMode,
  type WixV1ProductResponse,
  type WixV3Handle,
  type WixV3ProductWithInventoryResponse,
} from "@salvage/types";
import { WixApiError, WixClientError, WixNetworkError, WixValidationError } from "./errors.js";
import {
  mapCatalogVersionCodeToMode,
  mapListingToLiveWixV3Payload,
  mapListingToWixV1InventoryPayload,
  mapListingToWixV1ProductPayload,
  mapListingToWixV3Payload,
  type WixLiveV3ProductPayload,
  type WixUpsertOptions,
} from "./mappers.js";
import {
  executeWithRetry,
  isRetryableHttpStatus,
  parseRetryAfterMs,
  type WixRetryConfig,
} from "./retry.js";

export const DEFAULT_WIX_API_BASE_URL = "https://www.wixapis.com";
export const DEFAULT_WIX_REQUEST_TIMEOUT_MS = 15_000;

export type WixAuthScheme = "auto" | "api-key" | "bearer";
export type WixWireFormat = "auto" | "canonical" | "wix-rest";

const VALID_AUTH_SCHEMES: readonly WixAuthScheme[] = ["auto", "api-key", "bearer"];
const VALID_WIRE_FORMATS: readonly WixWireFormat[] = ["auto", "canonical", "wix-rest"];

export interface WixClientConfig {
  readonly apiKey: string;
  readonly siteId: string;
  readonly accountId: string;
  readonly baseUrl?: string;
  readonly authScheme?: WixAuthScheme;
  readonly wireFormat?: WixWireFormat;
  readonly timeoutMs?: number;
  readonly retry?: WixRetryConfig;
  readonly fetch?: typeof globalThis.fetch;
  readonly catalogVersionCache?: Map<string, WixCatalogMode>;
}

export interface DetectCatalogVersionOptions {
  readonly forceRefresh?: boolean;
}

export interface WixUpsertResult {
  readonly catalogVersion: WixCatalogMode;
  readonly created: boolean;
  readonly wixProductId: string;
  readonly handle: WixV3Handle;
  readonly sku: string;
  readonly httpStatus: number;
  readonly retryCount: number;
  readonly product: WixV3ProductWithInventoryResponse["product"] | WixV1ProductResponse["product"];
  readonly inventory: WixV3ProductWithInventoryResponse["inventory"];
}

export interface WixClient {
  detectCatalogVersion(options?: DetectCatalogVersionOptions): Promise<WixCatalogMode>;
  clearCatalogVersionCache(): void;
  upsertListing(listing: Listing, options?: WixUpsertOptions): Promise<WixUpsertResult>;
}

interface RequestJsonOptions {
  readonly body?: unknown;
  readonly allowedStatuses?: readonly number[];
}

interface RequestJsonResponse {
  readonly status: number;
  readonly data: unknown;
  readonly retryCount: number;
}

function requireNonEmptyCredential(value: string | undefined, fieldName: string): string {
  const trimmed = (value ?? "").trim();
  if (trimmed.length === 0) {
    throw new WixClientError(`Wix client configuration requires a non-empty ${fieldName}`);
  }
  return trimmed;
}

function normalizeBaseUrl(rawBaseUrl: string | undefined): string {
  const candidate = (rawBaseUrl ?? DEFAULT_WIX_API_BASE_URL).trim();
  if (candidate.length === 0) {
    throw new WixClientError("Wix client baseUrl must be a non-empty HTTP or HTTPS URL");
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch (error) {
    throw new WixClientError(`Invalid Wix client baseUrl: "${candidate}"`, { cause: error });
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new WixClientError(
      `Invalid Wix client baseUrl protocol "${parsed.protocol}": expected http: or https:`,
    );
  }

  return parsed.toString().replace(/\/+$/, "");
}

export function isLiveWixHost(baseUrl: string): boolean {
  try {
    const hostname = new URL(baseUrl).hostname.toLowerCase();
    return hostname === "www.wixapis.com" || hostname.endsWith(".wixapis.com");
  } catch {
    return false;
  }
}

export function resolveAuthScheme(
  scheme: WixAuthScheme | undefined,
  baseUrl: string,
): "api-key" | "bearer" {
  if (scheme === "api-key" || scheme === "bearer") {
    return scheme;
  }
  return isLiveWixHost(baseUrl) ? "api-key" : "bearer";
}

export function formatAuthorizationHeader(
  apiKey: string,
  scheme: "api-key" | "bearer" = "bearer",
): string {
  if (scheme === "api-key") {
    return apiKey;
  }
  return /^Bearer\s+/i.test(apiKey) ? apiKey : `Bearer ${apiKey}`;
}

export function resolveWireFormat(
  format: WixWireFormat | undefined,
  baseUrl: string,
): "canonical" | "wix-rest" {
  if (format === "canonical" || format === "wix-rest") {
    return format;
  }
  return isLiveWixHost(baseUrl) ? "wix-rest" : "canonical";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function extractFirstQueriedProduct(
  data: unknown,
): { readonly id: string; readonly revision?: string } | null {
  if (!isRecord(data)) {
    throw new WixClientError("Invalid Wix product query response: expected a JSON object");
  }
  if (data.products === undefined) {
    return null;
  }
  if (!Array.isArray(data.products)) {
    throw new WixClientError("Invalid Wix product query response: products must be an array");
  }
  const first = data.products[0];
  if (!isRecord(first)) {
    return null;
  }
  if (typeof first.id !== "string" || first.id.trim().length === 0) {
    return null;
  }
  const revision =
    typeof first.revision === "string" && first.revision.trim().length > 0
      ? first.revision.trim()
      : undefined;
  return {
    id: first.id.trim(),
    ...(revision !== undefined ? { revision } : {}),
  };
}

function extractFirstQueriedProductId(data: unknown): string | null {
  return extractFirstQueriedProduct(data)?.id ?? null;
}

function parseLiveWixV3ProductResponse(
  data: unknown,
  fallbackPayload: WixLiveV3ProductPayload,
  fallbackSku: string,
): WixV3ProductWithInventoryResponse {
  if (!isRecord(data) || !isRecord(data.product)) {
    throw new WixClientError("Invalid live Wix V3 response: missing product object");
  }

  const rawProduct = data.product;
  const rawId = rawProduct.id;
  if (typeof rawId !== "string" || rawId.trim().length === 0) {
    throw new WixClientError("Invalid live Wix V3 response: product.id must be a non-empty string");
  }
  const productId = rawId.trim();

  const fallbackVariant = fallbackPayload.product.variantsInfo.variants[0];
  const rawVariantsInfo = isRecord(rawProduct.variantsInfo) ? rawProduct.variantsInfo : undefined;
  const rawVariants =
    rawVariantsInfo && Array.isArray(rawVariantsInfo.variants)
      ? rawVariantsInfo.variants
      : undefined;
  const firstVariant = rawVariants && isRecord(rawVariants[0]) ? rawVariants[0] : undefined;
  const rawInv =
    firstVariant && isRecord(firstVariant.inventoryItem) ? firstVariant.inventoryItem : undefined;

  const slugParse = WixV3HandleSchema.safeParse(rawProduct.slug);
  const handle = slugParse.success ? slugParse.data : fallbackPayload.product.slug;

  const name =
    typeof rawProduct.name === "string" && rawProduct.name.trim().length > 0
      ? rawProduct.name.trim()
      : fallbackPayload.product.name;

  const sku =
    firstVariant && typeof firstVariant.sku === "string" && firstVariant.sku.trim().length > 0
      ? firstVariant.sku.trim()
      : fallbackSku;

  const visible =
    typeof rawProduct.visible === "boolean" ? rawProduct.visible : fallbackPayload.product.visible;

  const updatedDate =
    typeof rawProduct.updatedDate === "string" && rawProduct.updatedDate.trim().length > 0
      ? rawProduct.updatedDate.trim()
      : undefined;

  const quantity =
    rawInv &&
    typeof rawInv.quantity === "number" &&
    Number.isInteger(rawInv.quantity) &&
    rawInv.quantity >= 0
      ? rawInv.quantity
      : fallbackVariant.inventoryItem.quantity;

  const trackQuantity =
    rawInv && typeof rawInv.trackQuantity === "boolean"
      ? rawInv.trackQuantity
      : fallbackVariant.inventoryItem.trackQuantity;

  const inStock =
    rawInv && typeof rawInv.inStock === "boolean"
      ? rawInv.inStock
      : fallbackVariant.inventoryItem.inStock;

  const inventoryId =
    rawInv && typeof rawInv.id === "string" && rawInv.id.trim().length > 0
      ? rawInv.id.trim()
      : `${productId}-inv`;

  const inventoryProductId =
    rawInv && typeof rawInv.productId === "string" && rawInv.productId.trim().length > 0
      ? rawInv.productId.trim()
      : productId;

  return WixV3ProductWithInventoryResponseSchema.parse({
    product: {
      id: productId,
      name,
      handle,
      sku,
      visible,
      ...(updatedDate !== undefined ? { updatedDate } : {}),
    },
    inventory: {
      id: inventoryId,
      productId: inventoryProductId,
      trackQuantity,
      quantity,
      inStock,
    },
  });
}

function parseResponseBody(rawText: string): unknown {
  const trimmed = rawText.trim();
  if (trimmed.length === 0) {
    return null;
  }

  try {
    return JSON.parse(trimmed) as unknown;
  } catch {
    return rawText;
  }
}

function extractErrorDetails(
  status: number,
  data: unknown,
): { readonly code: string; readonly message: string } {
  const defaultCode = `HTTP_${status}`;
  const defaultMessage = `Wix API returned HTTP ${status}`;

  if (typeof data === "object" && data !== null) {
    const record = data as Record<string, unknown>;
    const rawCode = record.code;
    const rawMessage = record.message;

    const code =
      typeof rawCode === "string" && rawCode.trim().length > 0 ? rawCode.trim() : defaultCode;
    let message =
      typeof rawMessage === "string" && rawMessage.trim().length > 0
        ? rawMessage.trim()
        : defaultMessage;

    if (isRecord(record.details) && isRecord(record.details.validationError)) {
      const violations = record.details.validationError.fieldViolations;
      if (Array.isArray(violations) && violations.length > 0) {
        const formattedViolations = violations
          .filter(isRecord)
          .map((v) => {
            const field = typeof v.field === "string" ? v.field : "";
            const desc = typeof v.description === "string" ? v.description : "";
            return field && desc ? `${field}: ${desc}` : field || desc;
          })
          .filter((entry) => entry.length > 0);
        if (formattedViolations.length > 0) {
          message = `${message} (${formattedViolations.join("; ")})`;
        }
      }
    }

    return { code, message };
  }

  if (typeof data === "string" && data.trim().length > 0) {
    return { code: defaultCode, message: data.trim() };
  }

  return { code: defaultCode, message: defaultMessage };
}

/** Creates a catalog-aware Wix Stores REST API client. */
export function createWixClient(config: WixClientConfig): WixClient {
  const apiKey = requireNonEmptyCredential(config.apiKey, "apiKey");
  const siteId = requireNonEmptyCredential(config.siteId, "siteId");
  const accountId = requireNonEmptyCredential(config.accountId, "accountId");
  const normalizedBaseUrl = normalizeBaseUrl(config.baseUrl);

  if (config.authScheme !== undefined && !VALID_AUTH_SCHEMES.includes(config.authScheme)) {
    throw new WixClientError(
      `Invalid Wix client authScheme "${String(config.authScheme)}": expected auto, api-key, or bearer`,
    );
  }
  if (config.wireFormat !== undefined && !VALID_WIRE_FORMATS.includes(config.wireFormat)) {
    throw new WixClientError(
      `Invalid Wix client wireFormat "${String(config.wireFormat)}": expected auto, canonical, or wix-rest`,
    );
  }

  const resolvedAuthScheme = resolveAuthScheme(config.authScheme, normalizedBaseUrl);
  const resolvedWireFormat = resolveWireFormat(config.wireFormat, normalizedBaseUrl);

  const timeoutMs = config.timeoutMs ?? DEFAULT_WIX_REQUEST_TIMEOUT_MS;
  if (!Number.isFinite(timeoutMs) || timeoutMs < 0) {
    throw new WixClientError("Wix client timeoutMs must be a finite non-negative number");
  }

  const fetchImpl = config.fetch ?? globalThis.fetch;
  if (typeof fetchImpl !== "function") {
    throw new WixClientError("Wix client requires a valid fetch implementation");
  }

  const catalogVersionCache = config.catalogVersionCache ?? new Map<string, WixCatalogMode>();
  const cacheKey = `${normalizedBaseUrl}::${siteId}`;
  const authorizationHeader = formatAuthorizationHeader(apiKey, resolvedAuthScheme);

  async function requestJson(
    method: string,
    path: string,
    options?: RequestJsonOptions,
  ): Promise<RequestJsonResponse> {
    const url = `${normalizedBaseUrl}${path}`;
    const headers: Record<string, string> = {
      Authorization: authorizationHeader,
      "wix-site-id": siteId,
      "wix-account-id": accountId,
      Accept: "application/json",
    };

    const bodyText = options?.body !== undefined ? JSON.stringify(options.body) : undefined;
    if (bodyText !== undefined) {
      headers["Content-Type"] = "application/json";
    }

    const allowedStatuses = options?.allowedStatuses ?? [];

    const { value, retryCount } = await executeWithRetry<{
      readonly status: number;
      readonly data: unknown;
    }>(async (attempt) => {
      let response: Response;
      let rawText: string;

      try {
        const requestInit: RequestInit = {
          method,
          headers,
          ...(bodyText !== undefined ? { body: bodyText } : {}),
          ...(timeoutMs > 0 ? { signal: AbortSignal.timeout(timeoutMs) } : {}),
        };
        response = await fetchImpl(url, requestInit);
        rawText = await response.text();
      } catch (error) {
        const detail = error instanceof Error ? error.message : String(error);
        return {
          retry: true,
          retryAfterMs: null,
          buildError: (finalRetryCount) =>
            new WixNetworkError({
              message: `Wix API request failed (${method} ${path}): ${detail}`,
              retryCount: finalRetryCount,
              method,
              path,
              cause: error,
            }),
        };
      }

      const data = parseResponseBody(rawText);
      const { code: errorCode, message: errorMessage } = extractErrorDetails(response.status, data);
      const retryAfterMs = parseRetryAfterMs(response.headers.get("retry-after"));
      const retryAfterSeconds = retryAfterMs !== null ? Math.ceil(retryAfterMs / 1000) : null;

      if (isRetryableHttpStatus(response.status)) {
        return {
          retry: true,
          retryAfterMs,
          buildError: (finalRetryCount) =>
            new WixApiError({
              message: errorMessage,
              status: response.status,
              code: errorCode,
              retryCount: finalRetryCount,
              method,
              path,
              retryAfterSeconds,
              responseBody: data,
            }),
        };
      }

      if (!response.ok && !allowedStatuses.includes(response.status)) {
        throw new WixApiError({
          message: errorMessage,
          status: response.status,
          code: errorCode,
          retryCount: attempt,
          method,
          path,
          retryAfterSeconds,
          responseBody: data,
        });
      }

      return {
        retry: false,
        value: {
          status: response.status,
          data,
        },
      };
    }, config.retry);

    return {
      status: value.status,
      data: value.data,
      retryCount,
    };
  }

  async function detectCatalogVersion(
    options?: DetectCatalogVersionOptions,
  ): Promise<WixCatalogMode> {
    if (!options?.forceRefresh) {
      const cached = catalogVersionCache.get(cacheKey);
      if (cached !== undefined) {
        return cached;
      }
    }

    let res: RequestJsonResponse;
    if (resolvedWireFormat === "wix-rest") {
      const provisionRes = await requestJson("GET", "/stores/v3/provision/version", {
        allowedStatuses: [404],
      });
      res =
        provisionRes.status === 404
          ? await requestJson("GET", "/stores/v1/catalog/version")
          : provisionRes;
    } else {
      res = await requestJson("GET", "/stores/v1/catalog/version");
    }

    const parsed = WixCatalogVersionResponseSchema.parse(res.data);
    const mode = mapCatalogVersionCodeToMode(parsed.catalogVersion);
    catalogVersionCache.set(cacheKey, mode);
    return mode;
  }

  function clearCatalogVersionCache(): void {
    catalogVersionCache.delete(cacheKey);
  }

  async function upsertListing(
    listing: Listing,
    options?: WixUpsertOptions,
  ): Promise<WixUpsertResult> {
    const preflight = validateForWixSync(listing);
    if (!preflight.valid) {
      throw new WixValidationError(preflight.errors);
    }

    const mode = await detectCatalogVersion();

    if (mode === "V3") {
      if (resolvedWireFormat === "wix-rest") {
        const handle = skuToWixHandle(preflight.data.sku);
        const livePayload = mapListingToLiveWixV3Payload(preflight.data, options);
        const queryRes = await requestJson("POST", "/stores/v3/products/query", {
          body: {
            query: {
              filter: { slug: handle },
              cursorPaging: { limit: 1 },
            },
          },
        });

        let totalRetries = queryRes.retryCount;
        const existing = extractFirstQueriedProduct(queryRes.data);
        let writeRes: RequestJsonResponse;
        let created: boolean;

        if (existing) {
          const patchPayload: WixLiveV3ProductPayload =
            existing.revision !== undefined
              ? {
                  product: {
                    ...livePayload.product,
                    revision: existing.revision,
                  },
                }
              : livePayload;
          writeRes = await requestJson(
            "PATCH",
            `/stores/v3/products/${encodeURIComponent(existing.id)}`,
            { body: patchPayload },
          );
          created = false;
        } else {
          writeRes = await requestJson("POST", "/stores/v3/products-with-inventory", {
            body: livePayload,
          });
          created = writeRes.status === 201 || writeRes.status === 200;
        }

        totalRetries += writeRes.retryCount;
        const parsed = parseLiveWixV3ProductResponse(
          writeRes.data,
          livePayload,
          preflight.data.sku,
        );

        return {
          catalogVersion: "V3",
          created,
          wixProductId: parsed.product.id,
          handle: parsed.product.handle,
          sku: parsed.product.sku,
          httpStatus: writeRes.status,
          retryCount: totalRetries,
          product: parsed.product,
          inventory: parsed.inventory,
        };
      }

      const payload = mapListingToWixV3Payload(preflight.data, options);
      const postRes = await requestJson("POST", "/stores/v3/products/with-inventory", {
        body: payload,
        allowedStatuses: [409],
      });

      let totalRetries = postRes.retryCount;
      let finalStatus = postRes.status;
      let finalData = postRes.data;
      let created = postRes.status === 201;

      if (postRes.status === 409) {
        const patchRes = await requestJson(
          "PATCH",
          `/stores/v3/products/by-handle/${encodeURIComponent(payload.product.handle)}`,
          { body: payload },
        );
        totalRetries += patchRes.retryCount;
        finalStatus = patchRes.status;
        finalData = patchRes.data;
        created = false;
      }

      const parsed = WixV3ProductWithInventoryResponseSchema.parse(finalData);
      return {
        catalogVersion: "V3",
        created,
        wixProductId: parsed.product.id,
        handle: parsed.product.handle,
        sku: parsed.product.sku,
        httpStatus: finalStatus,
        retryCount: totalRetries,
        product: parsed.product,
        inventory: parsed.inventory,
      };
    }

    const productPayload = mapListingToWixV1ProductPayload(preflight.data, options);
    const inventoryPayload = mapListingToWixV1InventoryPayload(options);

    if (resolvedWireFormat === "wix-rest") {
      const queryRes = await requestJson("POST", "/stores/v1/products/query", {
        body: {
          query: {
            filter: JSON.stringify({ sku: preflight.data.sku }),
          },
        },
      });
      let totalRetries = queryRes.retryCount;
      const existingId = extractFirstQueriedProductId(queryRes.data);

      let writeRes: RequestJsonResponse;
      let created: boolean;

      if (existingId) {
        writeRes = await requestJson(
          "PATCH",
          `/stores/v1/products/${encodeURIComponent(existingId)}`,
          {
            body: productPayload,
          },
        );
        created = false;
      } else {
        writeRes = await requestJson("POST", "/stores/v1/products", {
          body: productPayload,
        });
        created = writeRes.status === 201 || writeRes.status === 200;
      }

      totalRetries += writeRes.retryCount;
      const productResponse = WixV1ProductResponseSchema.parse(writeRes.data);

      const inventoryRes = await requestJson(
        "PATCH",
        `/stores/v2/inventoryItems/product/${encodeURIComponent(productResponse.product.id)}`,
        { body: inventoryPayload },
      );
      totalRetries += inventoryRes.retryCount;

      const isEmptyBody =
        inventoryRes.data === null ||
        (isRecord(inventoryRes.data) && Object.keys(inventoryRes.data).length === 0);
      const inventoryItem = isEmptyBody
        ? {
            id: `${productResponse.product.id}-inv`,
            productId: productResponse.product.id,
            ...inventoryPayload.inventoryItem,
          }
        : WixV1InventoryUpdateResponseSchema.parse(inventoryRes.data).inventoryItem;

      return {
        catalogVersion: "V1",
        created,
        wixProductId: productResponse.product.id,
        handle: skuToWixHandle(preflight.data.sku),
        sku: productResponse.product.sku,
        httpStatus: writeRes.status,
        retryCount: totalRetries,
        product: productResponse.product,
        inventory: inventoryItem,
      };
    }

    const lookupRes = await requestJson(
      "GET",
      `/stores/v1/products/by-sku/${encodeURIComponent(preflight.data.sku)}`,
      { allowedStatuses: [404] },
    );
    let totalRetries = lookupRes.retryCount;

    let writeRes: RequestJsonResponse;
    let created: boolean;

    if (lookupRes.status === 200) {
      const existing = WixV1ProductResponseSchema.parse(lookupRes.data);
      writeRes = await requestJson(
        "PATCH",
        `/stores/v1/products/${encodeURIComponent(existing.product.id)}`,
        { body: productPayload },
      );
      created = false;
    } else {
      writeRes = await requestJson("POST", "/stores/v1/products", {
        body: productPayload,
      });
      created = writeRes.status === 201;
    }

    totalRetries += writeRes.retryCount;
    const productResponse = WixV1ProductResponseSchema.parse(writeRes.data);

    const inventoryRes = await requestJson(
      "PATCH",
      `/stores/v2/inventoryItems/${encodeURIComponent(productResponse.product.id)}`,
      { body: inventoryPayload },
    );
    totalRetries += inventoryRes.retryCount;
    const inventoryResponse = WixV1InventoryUpdateResponseSchema.parse(inventoryRes.data);

    return {
      catalogVersion: "V1",
      created,
      wixProductId: productResponse.product.id,
      handle: skuToWixHandle(preflight.data.sku),
      sku: productResponse.product.sku,
      httpStatus: writeRes.status,
      retryCount: totalRetries,
      product: productResponse.product,
      inventory: inventoryResponse.inventoryItem,
    };
  }

  return {
    detectCatalogVersion,
    clearCatalogVersionCache,
    upsertListing,
  };
}

/** Creates a Wix client configured from environment variables with optional overrides. */
export function createWixClientFromEnv(
  env: Record<string, string | undefined> = process.env,
  overrides: Partial<WixClientConfig> = {},
): WixClient {
  const envBaseUrl = env.WIX_API_BASE_URL?.trim();
  const baseUrl =
    overrides.baseUrl ??
    (envBaseUrl && envBaseUrl.length > 0 ? envBaseUrl : DEFAULT_WIX_API_BASE_URL);

  const rawAuthScheme = env.WIX_AUTH_SCHEME?.trim();
  let authScheme = overrides.authScheme;
  if (authScheme === undefined && rawAuthScheme && rawAuthScheme.length > 0) {
    if (!VALID_AUTH_SCHEMES.includes(rawAuthScheme as WixAuthScheme)) {
      throw new WixClientError(
        `Invalid WIX_AUTH_SCHEME "${rawAuthScheme}": expected auto, api-key, or bearer`,
      );
    }
    authScheme = rawAuthScheme as WixAuthScheme;
  }

  const rawWireFormat = env.WIX_WIRE_FORMAT?.trim();
  let wireFormat = overrides.wireFormat;
  if (wireFormat === undefined && rawWireFormat && rawWireFormat.length > 0) {
    if (!VALID_WIRE_FORMATS.includes(rawWireFormat as WixWireFormat)) {
      throw new WixClientError(
        `Invalid WIX_WIRE_FORMAT "${rawWireFormat}": expected auto, canonical, or wix-rest`,
      );
    }
    wireFormat = rawWireFormat as WixWireFormat;
  }

  return createWixClient({
    ...overrides,
    apiKey: overrides.apiKey ?? env.WIX_API_KEY ?? "",
    siteId: overrides.siteId ?? env.WIX_SITE_ID ?? "",
    accountId: overrides.accountId ?? env.WIX_ACCOUNT_ID ?? "",
    baseUrl,
    ...(authScheme !== undefined ? { authScheme } : {}),
    ...(wireFormat !== undefined ? { wireFormat } : {}),
  });
}
