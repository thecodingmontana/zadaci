CREATE TABLE "app_calendar_feed" (
	"token" varchar(32) PRIMARY KEY,
	"member_id" varchar(16) NOT NULL UNIQUE,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "app_calendar_feed" ADD CONSTRAINT "app_calendar_feed_member_id_app_workspace_members_id_fkey" FOREIGN KEY ("member_id") REFERENCES "app_workspace_members"("id") ON DELETE CASCADE;