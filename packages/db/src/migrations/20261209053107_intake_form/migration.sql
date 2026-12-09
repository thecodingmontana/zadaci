CREATE TABLE "app_intake_form" (
	"token" varchar(32) PRIMARY KEY,
	"project_id" varchar(16) NOT NULL UNIQUE,
	"member_id" varchar(16) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "app_intake_form" ADD CONSTRAINT "app_intake_form_project_id_app_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "app_project"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "app_intake_form" ADD CONSTRAINT "app_intake_form_member_id_app_workspace_members_id_fkey" FOREIGN KEY ("member_id") REFERENCES "app_workspace_members"("id") ON DELETE CASCADE;