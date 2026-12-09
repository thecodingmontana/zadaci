CREATE TABLE "app_task_email" (
	"token" varchar(24) PRIMARY KEY,
	"member_id" varchar(16) NOT NULL,
	"project_id" varchar(16) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "task_email_member_project" ON "app_task_email" ("member_id","project_id");--> statement-breakpoint
ALTER TABLE "app_task_email" ADD CONSTRAINT "app_task_email_member_id_app_workspace_members_id_fkey" FOREIGN KEY ("member_id") REFERENCES "app_workspace_members"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "app_task_email" ADD CONSTRAINT "app_task_email_project_id_app_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "app_project"("id") ON DELETE CASCADE;