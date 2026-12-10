import process from "node:process";
import {
  WixCatalogVersionResponseSchema,
  WixV1InventoryUpdateResponseSchema,
  WixV1ProductResponseSchema,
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
  mapListingToWixV1InventoryPayload,
  mapListingToWixV1ProductPayload,
  mapListingToWixV3Payload,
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

export interface WixClientConfig {
  readonly apiKey: string;
  readonly siteId: string;
  readonly accountId: string;
  readonly baseUrl?: string;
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

function formatAuthorizationHeader(apiKey: string): string {
  return /^Bearer\s+/i.test(apiKey) ? apiKey : `Bearer ${apiKey}`;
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
    const message =
      typeof rawMessage === "string" && rawMessage.trim().length > 0
        ? rawMessage.trim()
        : defaultMessage;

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
  const authorizationHeader = formatAuthorizationHeader(apiKey);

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

    const res = await requestJson("GET", "/stores/v1/catalog/version");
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

  return createWixClient({
    ...overrides,
    apiKey: overrides.apiKey ?? env.WIX_API_KEY ?? "",
    siteId: overrides.siteId ?? env.WIX_SITE_ID ?? "",
    accountId: overrides.accountId ?? env.WIX_ACCOUNT_ID ?? "",
    baseUrl,
  });
}
