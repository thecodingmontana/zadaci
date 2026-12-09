CREATE TABLE "app_member_badge" (
	"member_id" varchar(16),
	"badge" varchar(24),
	"earned_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "app_member_badge_pkey" PRIMARY KEY("member_id","badge")
);
--> statement-breakpoint
ALTER TABLE "app_member_badge" ADD CONSTRAINT "app_member_badge_member_id_app_workspace_members_id_fkey" FOREIGN KEY ("member_id") REFERENCES "app_workspace_members"("id") ON DELETE CASCADE;