ALTER TABLE "projects" ADD COLUMN "referral_code" text;--> statement-breakpoint
-- Every existing project gets its code: six characters of the alphabet in REFERRAL_CODE_ALPHABET (no 0/O, 1/I/L), drawn again on a clash.
DO $$
DECLARE
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  row_id uuid;
  candidate text;
BEGIN
  FOR row_id IN SELECT "id" FROM "projects" WHERE "referral_code" IS NULL LOOP
    LOOP
      SELECT string_agg(substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1), '') INTO candidate FROM generate_series(1, 6);
      EXIT WHEN NOT EXISTS (SELECT 1 FROM "projects" WHERE "referral_code" = candidate);
    END LOOP;
    UPDATE "projects" SET "referral_code" = candidate WHERE "id" = row_id;
  END LOOP;
END $$;--> statement-breakpoint
ALTER TABLE "projects" ALTER COLUMN "referral_code" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "referred_by" uuid;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_referred_by_projects_id_fk" FOREIGN KEY ("referred_by") REFERENCES "public"."projects"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "projects_referred_by_idx" ON "projects" USING btree ("referred_by");--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_referral_code_unique" UNIQUE("referral_code");
