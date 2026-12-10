import type { ValidationFieldError } from "@salvage/types";

export class WixClientError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = new.target.name;
  }
}

export class WixValidationError extends WixClientError {
  readonly errors: readonly ValidationFieldError[];

  constructor(errors: readonly ValidationFieldError[], message?: string) {
    const fields = errors.map((err) => err.field).join(", ");
    const defaultMessage =
      fields.length > 0
        ? `Listing failed Wix sync preflight validation: ${fields}`
        : "Listing failed Wix sync preflight validation";
    super(message ?? defaultMessage);
    this.errors = errors;
  }
}

export interface WixApiErrorOptions {
  readonly message: string;
  readonly status: number;
  readonly code: string;
  readonly retryCount: number;
  readonly method: string;
  readonly path: string;
  readonly retryAfterSeconds?: number | null;
  readonly responseBody?: unknown;
}

export class WixApiError extends WixClientError {
  readonly status: number;
  readonly code: string;
  readonly retryCount: number;
  readonly method: string;
  readonly path: string;
  readonly retryAfterSeconds: number | null;
  readonly responseBody?: unknown;

  constructor(options: WixApiErrorOptions) {
    super(options.message);
    this.status = options.status;
    this.code = options.code;
    this.retryCount = options.retryCount;
    this.method = options.method;
    this.path = options.path;
    this.retryAfterSeconds = options.retryAfterSeconds ?? null;
    this.responseBody = options.responseBody;
  }
}

export interface WixNetworkErrorOptions {
  readonly message: string;
  readonly retryCount: number;
  readonly method: string;
  readonly path: string;
  readonly cause?: unknown;
}

export class WixNetworkError extends WixClientError {
  readonly retryCount: number;
  readonly method: string;
  readonly path: string;

  constructor(options: WixNetworkErrorOptions) {
    super(options.message, { cause: options.cause });
    this.retryCount = options.retryCount;
    this.method = options.method;
    this.path = options.path;
  }
}
