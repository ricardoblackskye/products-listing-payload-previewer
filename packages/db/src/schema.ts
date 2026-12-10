import type { Dimensions } from "@salvage/types";
import {
  char,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

export const syncStatusEnum = pgEnum("sync_status", [
  "DRAFT",
  "READY",
  "SYNCING",
  "SYNCED",
  "FAILED",
]);

export const conditionGradeEnum = pgEnum("condition_grade", [
  "EXCELLENT",
  "VERY_GOOD",
  "GOOD",
  "FAIR",
  "RESTORATION_REQUIRED",
]);

export const wixCatalogModeEnum = pgEnum("wix_catalog_mode", ["V1", "V3"]);

export const syncEventStatusEnum = pgEnum("sync_event_status", ["SUCCESS", "FAILED"]);

export const listings = pgTable("listings", {
  id: uuid("id").defaultRandom().primaryKey(),
  sku: varchar("sku", { length: 64 }).notNull().unique(),
  title: varchar("title", { length: 160 }).notNull(),
  description: text("description").notNull().default(""),
  price: numeric("price", { precision: 12, scale: 2 }).notNull(),
  currency: char("currency", { length: 3 }).notNull().default("USD"),
  dimensions: jsonb("dimensions").$type<Dimensions>().notNull(),
  conditionGrade: conditionGradeEnum("condition_grade").notNull(),
  periodEra: varchar("period_era", { length: 100 }).notNull(),
  mediaUrls: jsonb("media_urls").$type<string[]>().notNull().default([]),
  syncStatus: syncStatusEnum("sync_status").notNull().default("DRAFT"),
  wixProductId: varchar("wix_product_id", { length: 128 }),
  lastSyncedAt: timestamp("last_synced_at", { withTimezone: true, mode: "date" }),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
});

export const syncEvents = pgTable(
  "sync_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    listingId: uuid("listing_id")
      .notNull()
      .references(() => listings.id, { onDelete: "cascade" }),
    catalogVersion: wixCatalogModeEnum("catalog_version").notNull(),
    status: syncEventStatusEnum("status").notNull(),
    httpStatus: integer("http_status"),
    retryCount: integer("retry_count").notNull().default(0),
    errorMessage: text("error_message"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (table) => [index("sync_events_listing_created_idx").on(table.listingId, table.createdAt)],
);

export const dbSchema = {
  listings,
  syncEvents,
};

export type ListingRow = typeof listings.$inferSelect;
export type NewListingRow = typeof listings.$inferInsert;
export type SyncEventRow = typeof syncEvents.$inferSelect;
export type NewSyncEventRow = typeof syncEvents.$inferInsert;
