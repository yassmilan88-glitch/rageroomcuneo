CREATE TABLE "date_views" (
	"id" serial PRIMARY KEY,
	"visitor" text NOT NULL,
	"slot_date" text NOT NULL,
	"viewed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "date_views_viewed_at_idx" ON "date_views" ("viewed_at");