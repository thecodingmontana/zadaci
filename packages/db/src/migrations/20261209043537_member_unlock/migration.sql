CREATE TABLE "app_member_unlock" (
	"member_id" varchar(16),
	"item" varchar(24),
	"cost" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "app_member_unlock_pkey" PRIMARY KEY("member_id","item")
);
--> statement-breakpoint
ALTER TABLE "app_member_unlock" ADD CONSTRAINT "app_member_unlock_member_id_app_workspace_members_id_fkey" FOREIGN KEY ("member_id") REFERENCES "app_workspace_members"("id") ON DELETE CASCADE;