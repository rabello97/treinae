ALTER TABLE "meal_plan_items" ADD COLUMN "day" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "meal_plans" ADD COLUMN "days" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "meal_plans" ADD COLUMN "group_id" uuid;--> statement-breakpoint
CREATE INDEX "meal_plans_group_idx" ON "meal_plans" USING btree ("group_id");