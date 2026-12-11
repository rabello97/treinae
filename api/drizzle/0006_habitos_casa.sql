ALTER TABLE "accounts" ADD COLUMN "household_goal_kg" real;--> statement-breakpoint
ALTER TABLE "notification_settings" ADD COLUMN "protein_reminder" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "notification_settings" ADD COLUMN "protein_time" text DEFAULT '16:00' NOT NULL;--> statement-breakpoint
ALTER TABLE "notification_settings" ADD COLUMN "weigh_reminder" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "notification_settings" ADD COLUMN "weigh_weekday" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "notification_settings" ADD COLUMN "weigh_time" text DEFAULT '07:30' NOT NULL;--> statement-breakpoint
ALTER TABLE "notification_settings" ADD COLUMN "weekend_reminder" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "notification_settings" ADD COLUMN "last_protein_on" date;--> statement-breakpoint
ALTER TABLE "notification_settings" ADD COLUMN "last_weigh_on" date;--> statement-breakpoint
ALTER TABLE "notification_settings" ADD COLUMN "last_weekend_on" date;--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "share_household" boolean DEFAULT false NOT NULL;--> statement-breakpoint
UPDATE "profiles" SET "share_household" = true WHERE "id" IN (SELECT "profile_id" FROM "profile_members" WHERE "role" = 'owner');
