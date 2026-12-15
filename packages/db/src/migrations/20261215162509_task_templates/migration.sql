CREATE TABLE "app_task_template" (
	"id" varchar(16) PRIMARY KEY,
	"workspace_id" varchar(16) NOT NULL,
	"name" varchar(100) NOT NULL,
	"title" varchar(500) NOT NULL,
	"description" text,
	"priority" "priority" DEFAULT 'none'::"priority" NOT NULL,
	"labels" text[] DEFAULT '{}'::text[] NOT NULL,
	"estimate" varchar(20),
	"subtasks" jsonb DEFAULT '[]' NOT NULL,
	"created_by" varchar(16),
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "task_template_workspace_id_idx" ON "app_task_template" ("workspace_id");--> statement-breakpoint
CREATE INDEX "task_template_created_by_idx" ON "app_task_template" ("created_by");--> statement-breakpoint
ALTER TABLE "app_task_template" ADD CONSTRAINT "app_task_template_workspace_id_app_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "app_workspace"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "app_task_template" ADD CONSTRAINT "app_task_template_created_by_app_workspace_members_id_fkey" FOREIGN KEY ("created_by") REFERENCES "app_workspace_members"("id") ON DELETE SET NULL;--> statement-breakpoint
-- closed to the Supabase API roles, like every app table: only the API server reads it
ALTER TABLE "app_task_template" ENABLE ROW LEVEL SECURITY;
