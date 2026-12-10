CREATE TYPE "public"."condition_grade" AS ENUM('EXCELLENT', 'VERY_GOOD', 'GOOD', 'FAIR', 'RESTORATION_REQUIRED');--> statement-breakpoint
CREATE TYPE "public"."sync_event_status" AS ENUM('SUCCESS', 'FAILED');--> statement-breakpoint
CREATE TYPE "public"."sync_status" AS ENUM('DRAFT', 'READY', 'SYNCING', 'SYNCED', 'FAILED');--> statement-breakpoint
CREATE TYPE "public"."wix_catalog_mode" AS ENUM('V1', 'V3');--> statement-breakpoint
CREATE TABLE "listings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sku" varchar(64) NOT NULL,
	"title" varchar(160) NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"price" numeric(12, 2) NOT NULL,
	"currency" char(3) DEFAULT 'USD' NOT NULL,
	"dimensions" jsonb NOT NULL,
	"condition_grade" "condition_grade" NOT NULL,
	"period_era" varchar(100) NOT NULL,
	"media_urls" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"sync_status" "sync_status" DEFAULT 'DRAFT' NOT NULL,
	"wix_product_id" varchar(128),
	"last_synced_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "listings_sku_unique" UNIQUE("sku")
);
--> statement-breakpoint
CREATE TABLE "sync_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"listing_id" uuid NOT NULL,
	"catalog_version" "wix_catalog_mode" NOT NULL,
	"status" "sync_event_status" NOT NULL,
	"http_status" integer,
	"retry_count" integer DEFAULT 0 NOT NULL,
	"error_message" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "sync_events" ADD CONSTRAINT "sync_events_listing_id_listings_id_fk" FOREIGN KEY ("listing_id") REFERENCES "public"."listings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "sync_events_listing_created_idx" ON "sync_events" USING btree ("listing_id","created_at");