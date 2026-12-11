import { describe, expect, it } from "vitest";
import { isLoopbackDatabaseHost, resolveDatabaseUrl, resolvePoolSslConfig } from "./client.js";

describe("isLoopbackDatabaseHost", () => {
  it("recognizes IPv4, IPv6, and localhost loopback hostnames", () => {
    expect(isLoopbackDatabaseHost("127.0.0.1")).toBe(true);
    expect(isLoopbackDatabaseHost("localhost")).toBe(true);
    expect(isLoopbackDatabaseHost(" Localhost ")).toBe(true);
    expect(isLoopbackDatabaseHost("::1")).toBe(true);
    expect(isLoopbackDatabaseHost("[::1]")).toBe(true);
  });

  it("returns false for remote Supabase hosts", () => {
    expect(isLoopbackDatabaseHost("aws-0-eu-west-2.pooler.supabase.com")).toBe(false);
    expect(isLoopbackDatabaseHost("db.example.supabase.co")).toBe(false);
  });
});

describe("resolvePoolSslConfig", () => {
  it("disables SSL auto-configuration for local 127.0.0.1 without sslmode", () => {
    expect(resolvePoolSslConfig("postgresql://127.0.0.1:5432/salvage_hub", {})).toBeUndefined();
  });

  it("enables TLS following libpq sslmode=require semantics without CA failure", () => {
    expect(
      resolvePoolSslConfig("postgresql://localhost:5432/salvage_hub?sslmode=require", {}),
    ).toEqual({
      rejectUnauthorized: false,
    });
  });

  it("enables verified TLS when sslmode=verify-full or verify-ca is requested", () => {
    expect(
      resolvePoolSslConfig(
        "postgresql://aws-0-eu-west-2.pooler.supabase.com:5432/postgres?sslmode=verify-full",
        {},
      ),
    ).toEqual({
      rejectUnauthorized: true,
    });
  });

  it("enables TLS compatible with Supabase Supavisor Session Pooler URIs without sslmode", () => {
    expect(
      resolvePoolSslConfig("postgresql://aws-0-eu-west-2.pooler.supabase.com:5432/postgres", {}),
    ).toEqual({
      rejectUnauthorized: false,
    });
  });

  it("enables verified TLS by default for non-pooler remote hosts and honors explicit env overrides", () => {
    expect(resolvePoolSslConfig("postgresql://db.example.supabase.co:5432/postgres", {})).toEqual({
      rejectUnauthorized: true,
    });
    expect(
      resolvePoolSslConfig("postgresql://db.example.supabase.co:5432/postgres", {
        DATABASE_SSL_REJECT_UNAUTHORIZED: "false",
      }),
    ).toEqual({
      rejectUnauthorized: false,
    });
    expect(
      resolvePoolSslConfig("postgresql://aws-0-eu-west-2.pooler.supabase.com:5432/postgres", {
        DATABASE_SSL_REJECT_UNAUTHORIZED: "true",
      }),
    ).toEqual({
      rejectUnauthorized: true,
    });
  });

  it("returns false when any URI sets sslmode=disable", () => {
    expect(
      resolvePoolSslConfig(
        "postgresql://aws-0-eu-west-2.pooler.supabase.com:5432/postgres?sslmode=disable",
        {},
      ),
    ).toBe(false);
    expect(
      resolvePoolSslConfig("postgresql://127.0.0.1:5432/salvage_hub?sslmode=disable", {}),
    ).toBe(false);
  });

  it("returns undefined for unparseable connection strings", () => {
    expect(resolvePoolSslConfig("not-a-valid-url", {})).toBeUndefined();
  });
});

describe("resolveDatabaseUrl", () => {
  it("prefers explicit connectionString over env.DATABASE_URL", () => {
    expect(
      resolveDatabaseUrl("postgresql://127.0.0.1:5432/explicit", {
        DATABASE_URL: "postgresql://127.0.0.1:5432/from-env",
      }),
    ).toBe("postgresql://127.0.0.1:5432/explicit");
  });

  it("uses env.DATABASE_URL when connectionString is omitted", () => {
    expect(
      resolveDatabaseUrl(undefined, {
        DATABASE_URL: "postgresql://aws-0-eu-west-2.pooler.supabase.com:5432/postgres",
      }),
    ).toBe("postgresql://aws-0-eu-west-2.pooler.supabase.com:5432/postgres");
  });
});
