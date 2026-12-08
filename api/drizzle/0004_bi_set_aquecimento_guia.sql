ALTER TABLE "exercises" ADD COLUMN "cues_source" text;--> statement-breakpoint
ALTER TABLE "plan_exercises" ADD COLUMN "superset_next" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "plan_exercises" ADD COLUMN "role" text DEFAULT 'main' NOT NULL;