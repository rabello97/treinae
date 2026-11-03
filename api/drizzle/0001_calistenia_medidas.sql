CREATE TABLE "body_measurements" (
	"id" uuid PRIMARY KEY NOT NULL,
	"profile_id" uuid NOT NULL,
	"date" date NOT NULL,
	"weight_kg" real,
	"body_fat_pct" real,
	"neck_cm" real,
	"chest_cm" real,
	"waist_cm" real,
	"hip_cm" real,
	"arm_cm" real,
	"thigh_cm" real,
	"calf_cm" real,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "exercises" ADD COLUMN "chain" text;--> statement-breakpoint
ALTER TABLE "exercises" ADD COLUMN "step" integer;--> statement-breakpoint
ALTER TABLE "body_measurements" ADD CONSTRAINT "body_measurements_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "body_measurements_profile_date_idx" ON "body_measurements" USING btree ("profile_id","date");