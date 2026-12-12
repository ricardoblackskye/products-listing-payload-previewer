import type { IncomingMessage, ServerResponse } from "node:http";
import {
  CurrencyCodeSchema,
  SkuSchema,
  WixCatalogModeSchema,
  WixV1CreateProductRequestSchema,
  WixV1InventoryUpdateRequestSchema,
  WixV3CreateProductWithInventoryRequestSchema,
  formatZodErrors,
  skuToWixHandle,
  type ValidationFieldError,
} from "@salvage/types";
import type {
  WixMockAdminConfigPatch,
  WixMockLiveV3ProductRequest,
  WixMockStore,
} from "./store.js";

const MAX_BODY_BYTES = 1_048_576;

function sendJson(
  res: ServerResponse,
  statusCode: number,
  body: unknown,
  extraHeaders: Record<string, string> = {},
): void {
  const payload = JSON.stringify(body);
  res.writeHead(statusCode, {
    "content-type": "application/json; charset=utf-8",
    "content-length": String(Buffer.byteLength(payload)),
    ...extraHeaders,
  });
  res.end(payload);
}

async function readJsonBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let totalBytes = 0;

  for await (const chunk of req) {
    const buffer = typeof chunk === "string" ? Buffer.from(chunk) : (chunk as Buffer);
    totalBytes += buffer.length;
    if (totalBytes > MAX_BODY_BYTES) {
      throw new Error("PAYLOAD_TOO_LARGE");
    }
    chunks.push(buffer);
  }

  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (!raw) {
    return {};
  }
  return JSON.parse(raw) as unknown;
}

async function tryReadJsonBody(
  req: IncomingMessage,
  res: ServerResponse,
): Promise<{ readonly ok: true; readonly data: unknown } | { readonly ok: false }> {
  try {
    const data = await readJsonBody(req);
    return { ok: true, data };
  } catch (error) {
    const status = error instanceof Error && error.message === "PAYLOAD_TOO_LARGE" ? 413 : 400;
    sendJson(res, status, { code: "INVALID_JSON", message: "Malformed JSON request body" });
    return { ok: false };
  }
}

function getHeaderValue(req: IncomingMessage, name: string): string {
  const raw = req.headers[name.toLowerCase()];
  if (Array.isArray(raw)) {
    return (raw[0] ?? "").trim();
  }
  return typeof raw === "string" ? raw.trim() : "";
}

function validateWixHeaders(req: IncomingMessage, store: WixMockStore): string | null {
  const authorization = getHeaderValue(req, "authorization");
  const siteId = getHeaderValue(req, "wix-site-id");
  const accountId = getHeaderValue(req, "wix-account-id");

  const missing: string[] = [];
  if (!authorization) missing.push("Authorization");
  if (!siteId) missing.push("wix-site-id");
  if (!accountId) missing.push("wix-account-id");

  if (missing.length > 0) {
    return `Missing required Wix header(s): ${missing.join(", ")}`;
  }

  const expected = store.getExpectedAuth();
  if (expected.apiKey) {
    const normalizedAuth = authorization.replace(/^Bearer\s+/i, "").trim();
    if (normalizedAuth !== expected.apiKey && authorization !== expected.apiKey) {
      return "Invalid Authorization header";
    }
  }
  if (expected.siteId && siteId !== expected.siteId) {
    return "Invalid wix-site-id header";
  }
  if (expected.accountId && accountId !== expected.accountId) {
    return "Invalid wix-account-id header";
  }

  return null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function extractFilterEqString(value: unknown): string | undefined {
  if (typeof value === "string" && value.trim().length > 0) {
    return value.trim();
  }
  if (isRecord(value) && typeof value.$eq === "string" && value.$eq.trim().length > 0) {
    return value.$eq.trim();
  }
  return undefined;
}

function parseLiveV3ProductRequest(
  body: unknown,
):
  | { readonly ok: true; readonly data: WixMockLiveV3ProductRequest }
  | { readonly ok: false; readonly details: readonly ValidationFieldError[] } {
  const details: ValidationFieldError[] = [];
  const addError = (field: string, message: string, code = "invalid_value"): void => {
    details.push({ field, message, code });
  };

  if (!isRecord(body) || !isRecord(body.product)) {
    addError("product", "product object is required", "invalid_type");
    return { ok: false, details };
  }

  const product = body.product;
  const rawName = product.name;
  if (typeof rawName !== "string" || rawName.trim().length === 0 || rawName.trim().length > 160) {
    addError("product.name", "product.name must be a non-empty string up to 160 characters");
  }

  if (product.productType !== "PHYSICAL") {
    addError("product.productType", 'product.productType must be "PHYSICAL"');
  }

  if (product.slug !== undefined && typeof product.slug !== "string") {
    addError("product.slug", "product.slug must be a string", "invalid_type");
  }

  if (
    product.description !== undefined &&
    (typeof product.description !== "string" || product.description.trim().length > 5000)
  ) {
    addError("product.description", "product.description must be a string up to 5000 characters");
  }

  if (product.visible !== undefined && typeof product.visible !== "boolean") {
    addError("product.visible", "product.visible must be a boolean", "invalid_type");
  }

  const variantsInfo = product.variantsInfo;
  const variants = isRecord(variantsInfo) ? variantsInfo.variants : undefined;
  const primaryVariant = Array.isArray(variants) && variants.length > 0 ? variants[0] : undefined;

  if (!isRecord(primaryVariant)) {
    addError(
      "product.variantsInfo.variants",
      "product.variantsInfo.variants must contain at least one variant object",
    );
    return { ok: false, details };
  }

  const skuResult = SkuSchema.safeParse(primaryVariant.sku);
  if (!skuResult.success) {
    for (const issue of formatZodErrors(skuResult.error)) {
      addError("product.variantsInfo.variants.0.sku", issue.message, issue.code);
    }
  } else {
    try {
      skuToWixHandle(skuResult.data);
    } catch (error) {
      addError(
        "product.variantsInfo.variants.0.sku",
        error instanceof Error ? error.message : "Invalid SKU for Wix handle",
      );
    }
  }

  const price = primaryVariant.price;
  const actualPrice = isRecord(price) ? price.actualPrice : undefined;
  const rawAmount = isRecord(actualPrice) ? actualPrice.amount : undefined;
  if (
    typeof rawAmount !== "string" ||
    !/^\d+(?:\.\d{1,2})?$/.test(rawAmount.trim()) ||
    !(Number(rawAmount.trim()) > 0)
  ) {
    addError(
      "product.variantsInfo.variants.0.price.actualPrice.amount",
      "amount must be a positive decimal string with up to 2 decimal places",
    );
  }

  let currency: string | undefined;
  if (isRecord(actualPrice) && actualPrice.currency !== undefined) {
    const parsedCurrency = CurrencyCodeSchema.safeParse(actualPrice.currency);
    if (!parsedCurrency.success) {
      addError(
        "product.variantsInfo.variants.0.price.actualPrice.currency",
        "currency must be a 3-letter uppercase ISO-4217 code",
      );
    } else {
      currency = parsedCurrency.data;
    }
  }

  let inventoryItem:
    | {
        readonly trackQuantity?: boolean;
        readonly quantity?: number;
        readonly inStock?: boolean;
      }
    | undefined;
  if (primaryVariant.inventoryItem !== undefined) {
    if (!isRecord(primaryVariant.inventoryItem)) {
      addError(
        "product.variantsInfo.variants.0.inventoryItem",
        "inventoryItem must be an object",
        "invalid_type",
      );
    } else {
      const rawInv = primaryVariant.inventoryItem;
      if (rawInv.trackQuantity !== undefined && typeof rawInv.trackQuantity !== "boolean") {
        addError(
          "product.variantsInfo.variants.0.inventoryItem.trackQuantity",
          "trackQuantity must be a boolean",
          "invalid_type",
        );
      }
      if (
        rawInv.quantity !== undefined &&
        (typeof rawInv.quantity !== "number" ||
          !Number.isInteger(rawInv.quantity) ||
          rawInv.quantity < 0)
      ) {
        addError(
          "product.variantsInfo.variants.0.inventoryItem.quantity",
          "quantity must be a non-negative integer",
        );
      }
      if (rawInv.inStock !== undefined && typeof rawInv.inStock !== "boolean") {
        addError(
          "product.variantsInfo.variants.0.inventoryItem.inStock",
          "inStock must be a boolean",
          "invalid_type",
        );
      }
      inventoryItem = {
        ...(typeof rawInv.trackQuantity === "boolean"
          ? { trackQuantity: rawInv.trackQuantity }
          : {}),
        ...(typeof rawInv.quantity === "number" ? { quantity: rawInv.quantity } : {}),
        ...(typeof rawInv.inStock === "boolean" ? { inStock: rawInv.inStock } : {}),
      };
    }
  }

  if (
    details.length > 0 ||
    typeof rawName !== "string" ||
    !skuResult.success ||
    typeof rawAmount !== "string"
  ) {
    return { ok: false, details };
  }

  return {
    ok: true,
    data: {
      product: {
        name: rawName.trim(),
        productType: "PHYSICAL",
        ...(typeof product.slug === "string" ? { slug: product.slug.trim() } : {}),
        ...(typeof product.plainDescription === "string"
          ? { description: product.plainDescription.trim() }
          : typeof product.description === "string"
            ? { description: product.description.trim() }
            : {}),
        ...(typeof product.visible === "boolean" ? { visible: product.visible } : {}),
        variantsInfo: {
          variants: [
            {
              sku: skuResult.data,
              price: {
                actualPrice: {
                  amount: rawAmount.trim(),
                  ...(currency ? { currency } : {}),
                },
              },
              ...(inventoryItem !== undefined ? { inventoryItem } : {}),
            },
          ],
        },
      },
    },
  };
}

function parseLiveV3QueryFilter(body: unknown):
  | {
      readonly ok: true;
      readonly filter: { readonly slug?: string; readonly sku?: string; readonly limit?: number };
    }
  | { readonly ok: false; readonly details: readonly ValidationFieldError[] } {
  if (!isRecord(body)) {
    return {
      ok: false,
      details: [{ field: "root", message: "Request body must be an object", code: "invalid_type" }],
    };
  }

  const query = body.query;
  if (query !== undefined && !isRecord(query)) {
    return {
      ok: false,
      details: [{ field: "query", message: "query must be an object", code: "invalid_type" }],
    };
  }

  const rawFilter = isRecord(query) ? query.filter : undefined;
  if (rawFilter !== undefined && !isRecord(rawFilter)) {
    return {
      ok: false,
      details: [
        { field: "query.filter", message: "query.filter must be an object", code: "invalid_type" },
      ],
    };
  }

  const rawPaging = isRecord(query) ? query.cursorPaging : undefined;
  const rawLimit = isRecord(rawPaging) ? rawPaging.limit : undefined;
  const limit =
    typeof rawLimit === "number" && Number.isInteger(rawLimit) && rawLimit > 0
      ? rawLimit
      : undefined;

  const slug = isRecord(rawFilter) ? extractFilterEqString(rawFilter.slug) : undefined;
  const sku = isRecord(rawFilter)
    ? extractFilterEqString(rawFilter["variantsInfo.variants.sku"])
    : undefined;

  return {
    ok: true,
    filter: {
      ...(slug ? { slug } : {}),
      ...(sku ? { sku } : {}),
      ...(limit !== undefined ? { limit } : {}),
    },
  };
}

function parseLiveV1QueryFilter(
  body: unknown,
):
  | { readonly ok: true; readonly filter: { readonly sku?: string; readonly limit?: number } }
  | { readonly ok: false; readonly details: readonly ValidationFieldError[] } {
  if (!isRecord(body)) {
    return {
      ok: false,
      details: [{ field: "root", message: "Request body must be an object", code: "invalid_type" }],
    };
  }

  const query = body.query;
  if (query !== undefined && !isRecord(query)) {
    return {
      ok: false,
      details: [{ field: "query", message: "query must be an object", code: "invalid_type" }],
    };
  }

  let filterObj: Record<string, unknown> | undefined;
  const rawFilter = isRecord(query) ? query.filter : undefined;
  if (typeof rawFilter === "string") {
    const trimmed = rawFilter.trim();
    if (trimmed.length > 0) {
      try {
        const parsed = JSON.parse(trimmed) as unknown;
        if (!isRecord(parsed)) {
          return {
            ok: false,
            details: [
              {
                field: "query.filter",
                message: "query.filter JSON must represent an object",
                code: "invalid_type",
              },
            ],
          };
        }
        filterObj = parsed;
      } catch {
        return {
          ok: false,
          details: [
            {
              field: "query.filter",
              message: "query.filter must be valid JSON",
              code: "invalid_string",
            },
          ],
        };
      }
    }
  } else if (rawFilter !== undefined) {
    if (!isRecord(rawFilter)) {
      return {
        ok: false,
        details: [
          {
            field: "query.filter",
            message: "query.filter must be a JSON string or object",
            code: "invalid_type",
          },
        ],
      };
    }
    filterObj = rawFilter;
  }

  const rawPaging = isRecord(query) ? query.paging : undefined;
  const rawLimit = isRecord(rawPaging) ? rawPaging.limit : undefined;
  const limit =
    typeof rawLimit === "number" && Number.isInteger(rawLimit) && rawLimit > 0
      ? rawLimit
      : undefined;

  const sku = filterObj ? extractFilterEqString(filterObj.sku) : undefined;

  return {
    ok: true,
    filter: {
      ...(sku ? { sku } : {}),
      ...(limit !== undefined ? { limit } : {}),
    },
  };
}

function parseAdminConfigPatch(body: unknown): {
  readonly ok: boolean;
  readonly patch?: WixMockAdminConfigPatch;
  readonly error?: string;
} {
  if (typeof body !== "object" || body === null) {
    return { ok: false, error: "Request body must be a JSON object" };
  }

  const record = body as Record<string, unknown>;
  let mode: WixMockAdminConfigPatch["mode"];
  if (record.mode !== undefined) {
    const parsedMode = WixCatalogModeSchema.safeParse(record.mode);
    if (!parsedMode.success) {
      return { ok: false, error: 'mode must be "V1" or "V3"' };
    }
    mode = parsedMode.data;
  }

  let throttle429Count: number | undefined;
  if (record.throttle429Count !== undefined) {
    if (
      typeof record.throttle429Count !== "number" ||
      !Number.isInteger(record.throttle429Count) ||
      record.throttle429Count < 0
    ) {
      return { ok: false, error: "throttle429Count must be a non-negative integer" };
    }
    throttle429Count = record.throttle429Count;
  }

  let retryAfterSeconds: number | undefined;
  if (record.retryAfterSeconds !== undefined) {
    if (
      typeof record.retryAfterSeconds !== "number" ||
      !Number.isInteger(record.retryAfterSeconds) ||
      record.retryAfterSeconds < 1
    ) {
      return { ok: false, error: "retryAfterSeconds must be an integer >= 1" };
    }
    retryAfterSeconds = record.retryAfterSeconds;
  }

  const readNullableString = (key: string): string | null | undefined => {
    const val = record[key];
    if (val === undefined) return undefined;
    if (val === null) return null;
    if (typeof val === "string") return val;
    throw new Error(`${key} must be a string or null`);
  };

  try {
    return {
      ok: true,
      patch: {
        ...(mode !== undefined ? { mode } : {}),
        ...(throttle429Count !== undefined ? { throttle429Count } : {}),
        ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
        ...(record.expectedApiKey !== undefined
          ? { expectedApiKey: readNullableString("expectedApiKey") }
          : {}),
        ...(record.expectedSiteId !== undefined
          ? { expectedSiteId: readNullableString("expectedSiteId") }
          : {}),
        ...(record.expectedAccountId !== undefined
          ? { expectedAccountId: readNullableString("expectedAccountId") }
          : {}),
      },
    };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Invalid admin config payload",
    };
  }
}

export function createWixMockRequestHandler(
  store: WixMockStore,
): (req: IncomingMessage, res: ServerResponse) => Promise<void> {
  return async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const method = (req.method ?? "GET").toUpperCase();
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const pathname = url.pathname;

    // Health endpoint (no auth, no throttle)
    if (method === "GET" && pathname === "/health") {
      sendJson(res, 200, { status: "ok", catalogMode: store.getMode() });
      return;
    }

    // Admin control endpoints (no Wix auth, no throttle)
    if (pathname.startsWith("/__admin/")) {
      if (method === "GET" && pathname === "/__admin/state") {
        sendJson(res, 200, store.getState());
        return;
      }

      if (method === "POST" && pathname === "/__admin/reset") {
        sendJson(res, 200, store.reset());
        return;
      }

      if (method === "POST" && pathname === "/__admin/config") {
        const bodyResult = await tryReadJsonBody(req, res);
        if (!bodyResult.ok) {
          return;
        }

        const parsed = parseAdminConfigPatch(bodyResult.data);
        if (!parsed.ok || !parsed.patch) {
          sendJson(res, 400, { code: "INVALID_ADMIN_CONFIG", message: parsed.error });
          return;
        }

        sendJson(res, 200, store.configure(parsed.patch));
        return;
      }

      sendJson(res, 404, { code: "NOT_FOUND", message: `Unknown admin endpoint: ${pathname}` });
      return;
    }

    // All /stores/* endpoints require Wix headers and observe 429 throttling
    if (pathname.startsWith("/stores/")) {
      store.recordRequest();

      const authError = validateWixHeaders(req, store);
      if (authError) {
        sendJson(res, 401, { code: "UNAUTHORIZED", message: authError });
        return;
      }

      const throttle = store.consumeThrottle429();
      if (throttle.throttled) {
        sendJson(
          res,
          429,
          {
            code: "TOO_MANY_REQUESTS",
            message: "Simulated Wix Stores API rate limit exceeded",
          },
          { "retry-after": String(throttle.retryAfterSeconds) },
        );
        return;
      }

      // Catalog Versioning endpoints (valid in both V1 and V3 modes)
      if (
        method === "GET" &&
        (pathname === "/stores/v1/catalog/version" || pathname === "/stores/v3/provision/version")
      ) {
        sendJson(res, 200, store.getCatalogVersion());
        return;
      }

      // --- Catalog V3 Endpoints ---
      if (pathname.startsWith("/stores/v3/")) {
        if (store.getMode() !== "V3") {
          sendJson(res, 403, {
            code: "CATALOG_VERSION_MISMATCH",
            message: "Catalog V3 endpoints are forbidden while site is configured in V1 mode",
          });
          return;
        }

        if (method === "POST" && pathname === "/stores/v3/products/with-inventory") {
          const bodyResult = await tryReadJsonBody(req, res);
          if (!bodyResult.ok) {
            return;
          }

          const parsed = WixV3CreateProductWithInventoryRequestSchema.safeParse(bodyResult.data);
          if (!parsed.success) {
            sendJson(res, 400, {
              code: "VALIDATION_ERROR",
              message: "Invalid Catalog V3 product-with-inventory payload",
              details: formatZodErrors(parsed.error),
            });
            return;
          }

          const result = store.upsertV3ProductWithInventory(parsed.data);
          sendJson(res, result.created ? 201 : 200, result.response);
          return;
        }

        if (method === "POST" && pathname === "/stores/v3/products-with-inventory") {
          const bodyResult = await tryReadJsonBody(req, res);
          if (!bodyResult.ok) {
            return;
          }

          const parsed = parseLiveV3ProductRequest(bodyResult.data);
          if (!parsed.ok) {
            sendJson(res, 400, {
              code: "VALIDATION_ERROR",
              message: "Invalid live Catalog V3 products-with-inventory payload",
              details: parsed.details,
            });
            return;
          }

          const result = store.upsertLiveV3ProductWithInventory(parsed.data);
          sendJson(res, result.created ? 201 : 200, result.response);
          return;
        }

        if (method === "POST" && pathname === "/stores/v3/products/query") {
          const bodyResult = await tryReadJsonBody(req, res);
          if (!bodyResult.ok) {
            return;
          }

          const parsed = parseLiveV3QueryFilter(bodyResult.data);
          if (!parsed.ok) {
            sendJson(res, 400, {
              code: "VALIDATION_ERROR",
              message: "Invalid Catalog V3 query payload",
              details: parsed.details,
            });
            return;
          }

          sendJson(res, 200, store.queryLiveV3Products(parsed.filter));
          return;
        }

        const v3HandleMatch = /^\/stores\/v3\/products\/by-handle\/([^/]+)$/.exec(pathname);
        if (v3HandleMatch?.[1]) {
          const handle = decodeURIComponent(v3HandleMatch[1]);
          if (method === "GET") {
            const found = store.getV3ProductByHandle(handle);
            if (!found) {
              sendJson(res, 404, {
                code: "PRODUCT_NOT_FOUND",
                message: `Product with handle "${handle}" not found`,
              });
              return;
            }
            sendJson(res, 200, found);
            return;
          }

          if (method === "PATCH") {
            const bodyResult = await tryReadJsonBody(req, res);
            if (!bodyResult.ok) {
              return;
            }

            const parsed = WixV3CreateProductWithInventoryRequestSchema.safeParse(bodyResult.data);
            if (!parsed.success) {
              sendJson(res, 400, {
                code: "VALIDATION_ERROR",
                message: "Invalid Catalog V3 product update payload",
                details: formatZodErrors(parsed.error),
              });
              return;
            }

            const updated = store.updateV3ProductByHandle(handle, parsed.data);
            if (!updated) {
              sendJson(res, 404, {
                code: "PRODUCT_NOT_FOUND",
                message: `Product with handle "${handle}" not found`,
              });
              return;
            }
            sendJson(res, 200, updated);
            return;
          }
        }

        const v3IdMatch = /^\/stores\/v3\/products\/([^/]+)$/.exec(pathname);
        if (
          method === "PATCH" &&
          v3IdMatch?.[1] &&
          v3IdMatch[1] !== "by-handle" &&
          v3IdMatch[1] !== "query" &&
          v3IdMatch[1] !== "with-inventory"
        ) {
          const productId = decodeURIComponent(v3IdMatch[1]);
          const bodyResult = await tryReadJsonBody(req, res);
          if (!bodyResult.ok) {
            return;
          }

          const parsed = parseLiveV3ProductRequest(bodyResult.data);
          if (!parsed.ok) {
            sendJson(res, 400, {
              code: "VALIDATION_ERROR",
              message: "Invalid live Catalog V3 product update payload",
              details: parsed.details,
            });
            return;
          }

          const updated = store.updateLiveV3Product(productId, parsed.data);
          if (!updated) {
            sendJson(res, 404, {
              code: "PRODUCT_NOT_FOUND",
              message: `Product "${productId}" not found`,
            });
            return;
          }
          sendJson(res, 200, updated);
          return;
        }

        sendJson(res, 404, { code: "NOT_FOUND", message: `Unknown V3 endpoint: ${pathname}` });
        return;
      }

      // --- Catalog V1 Endpoints ---
      if (
        pathname.startsWith("/stores/v1/products") ||
        pathname.startsWith("/stores/v2/inventoryItems/")
      ) {
        if (store.getMode() !== "V1") {
          sendJson(res, 403, {
            code: "CATALOG_VERSION_MISMATCH",
            message: "Catalog V1 endpoints are forbidden while site is configured in V3 mode",
          });
          return;
        }

        if (method === "POST" && pathname === "/stores/v1/products") {
          const bodyResult = await tryReadJsonBody(req, res);
          if (!bodyResult.ok) {
            return;
          }

          const parsed = WixV1CreateProductRequestSchema.safeParse(bodyResult.data);
          if (!parsed.success) {
            sendJson(res, 400, {
              code: "VALIDATION_ERROR",
              message: "Invalid Catalog V1 product payload",
              details: formatZodErrors(parsed.error),
            });
            return;
          }

          const result = store.createOrUpdateV1Product(parsed.data);
          sendJson(res, result.created ? 201 : 200, result.response);
          return;
        }

        if (method === "POST" && pathname === "/stores/v1/products/query") {
          const bodyResult = await tryReadJsonBody(req, res);
          if (!bodyResult.ok) {
            return;
          }

          const parsed = parseLiveV1QueryFilter(bodyResult.data);
          if (!parsed.ok) {
            sendJson(res, 400, {
              code: "VALIDATION_ERROR",
              message: "Invalid Catalog V1 query payload",
              details: parsed.details,
            });
            return;
          }

          sendJson(res, 200, store.queryV1Products(parsed.filter));
          return;
        }

        const v1SkuMatch = /^\/stores\/v1\/products\/by-sku\/([^/]+)$/.exec(pathname);
        if (method === "GET" && v1SkuMatch?.[1]) {
          const sku = decodeURIComponent(v1SkuMatch[1]);
          const found = store.getV1ProductBySku(sku);
          if (!found) {
            sendJson(res, 404, {
              code: "PRODUCT_NOT_FOUND",
              message: `Product with SKU "${sku}" not found`,
            });
            return;
          }
          sendJson(res, 200, found);
          return;
        }

        const v1IdMatch = /^\/stores\/v1\/products\/([^/]+)$/.exec(pathname);
        if (
          method === "PATCH" &&
          v1IdMatch?.[1] &&
          v1IdMatch[1] !== "by-sku" &&
          v1IdMatch[1] !== "query"
        ) {
          const productId = decodeURIComponent(v1IdMatch[1]);
          const bodyResult = await tryReadJsonBody(req, res);
          if (!bodyResult.ok) {
            return;
          }

          const parsed = WixV1CreateProductRequestSchema.safeParse(bodyResult.data);
          if (!parsed.success) {
            sendJson(res, 400, {
              code: "VALIDATION_ERROR",
              message: "Invalid Catalog V1 product update payload",
              details: formatZodErrors(parsed.error),
            });
            return;
          }

          const updated = store.updateV1Product(productId, parsed.data);
          if (!updated) {
            sendJson(res, 404, {
              code: "PRODUCT_NOT_FOUND",
              message: `Product "${productId}" not found`,
            });
            return;
          }
          sendJson(res, 200, updated);
          return;
        }

        const v1InvProductMatch = /^\/stores\/v2\/inventoryItems\/product\/([^/]+)$/.exec(pathname);
        const v1InvDirectMatch = /^\/stores\/v2\/inventoryItems\/([^/]+)$/.exec(pathname);
        const v1InvRawId =
          v1InvProductMatch?.[1] ??
          (v1InvDirectMatch?.[1] !== "product" ? v1InvDirectMatch?.[1] : undefined);
        if ((method === "PATCH" || method === "POST") && v1InvRawId) {
          const productId = decodeURIComponent(v1InvRawId);
          const bodyResult = await tryReadJsonBody(req, res);
          if (!bodyResult.ok) {
            return;
          }

          const parsed = WixV1InventoryUpdateRequestSchema.safeParse(bodyResult.data);
          if (!parsed.success) {
            sendJson(res, 400, {
              code: "VALIDATION_ERROR",
              message: "Invalid Catalog V1 inventory payload",
              details: formatZodErrors(parsed.error),
            });
            return;
          }

          const updated = store.updateV1Inventory(productId, parsed.data);
          if (!updated) {
            sendJson(res, 404, {
              code: "PRODUCT_NOT_FOUND",
              message: `Product "${productId}" not found for inventory update`,
            });
            return;
          }
          sendJson(res, 200, updated);
          return;
        }
      }
    }

    sendJson(res, 404, { code: "NOT_FOUND", message: `Route not found: ${method} ${pathname}` });
  };
}
