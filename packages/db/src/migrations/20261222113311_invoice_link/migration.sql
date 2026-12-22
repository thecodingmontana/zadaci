CREATE TABLE "app_invoice_link" (
	"id" varchar(16) PRIMARY KEY,
	"project_id" varchar(16) NOT NULL,
	"url" text NOT NULL,
	"number" text NOT NULL,
	"status" text NOT NULL,
	"total_minor" bigint NOT NULL,
	"currency" varchar(3) NOT NULL,
	"task_ids" varchar(16)[] DEFAULT '{}'::varchar(16)[] NOT NULL,
	"linked_by" varchar(16),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "invoice_link_url_idx" ON "app_invoice_link" ("project_id","url");--> statement-breakpoint
ALTER TABLE "app_invoice_link" ADD CONSTRAINT "app_invoice_link_project_id_app_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "app_project"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "app_invoice_link" ADD CONSTRAINT "app_invoice_link_linked_by_app_user_id_fkey" FOREIGN KEY ("linked_by") REFERENCES "app_user"("id") ON DELETE SET NULL;