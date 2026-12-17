CREATE TABLE "app_invloo_account" (
	"user_id" varchar(16) PRIMARY KEY,
	"email" text,
	"token" text NOT NULL,
	"refresh_token" text,
	"expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app_invloo_client" (
	"issuer" text PRIMARY KEY,
	"client_id" text NOT NULL,
	"client_secret" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app_project_billing" (
	"project_id" varchar(16) PRIMARY KEY,
	"workspace" text NOT NULL,
	"contact_id" text NOT NULL,
	"contact_name" text NOT NULL,
	"currency" varchar(3) NOT NULL,
	"method" text DEFAULT 'hourly' NOT NULL,
	"rate_minor" integer,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app_project_invoice" (
	"id" varchar(16) PRIMARY KEY,
	"project_id" varchar(16) NOT NULL,
	"workspace" text NOT NULL,
	"invoice_id" text NOT NULL,
	"link" text NOT NULL,
	"total_minor" integer NOT NULL,
	"currency" varchar(3) NOT NULL,
	"created_by" varchar(16),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app_project_invoice_entry" (
	"time_entry_id" varchar(16) PRIMARY KEY,
	"invoice_id" varchar(16) NOT NULL,
	"seconds" integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX "project_invoice_project_idx" ON "app_project_invoice" ("project_id");--> statement-breakpoint
CREATE UNIQUE INDEX "project_invoice_draft_idx" ON "app_project_invoice" ("project_id","invoice_id");--> statement-breakpoint
CREATE INDEX "project_invoice_entry_invoice_idx" ON "app_project_invoice_entry" ("invoice_id");--> statement-breakpoint
ALTER TABLE "app_invloo_account" ADD CONSTRAINT "app_invloo_account_user_id_app_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "app_user"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "app_project_billing" ADD CONSTRAINT "app_project_billing_project_id_app_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "app_project"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "app_project_invoice" ADD CONSTRAINT "app_project_invoice_project_id_app_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "app_project"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "app_project_invoice" ADD CONSTRAINT "app_project_invoice_created_by_app_user_id_fkey" FOREIGN KEY ("created_by") REFERENCES "app_user"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "app_project_invoice_entry" ADD CONSTRAINT "app_project_invoice_entry_time_entry_id_app_time_entry_id_fkey" FOREIGN KEY ("time_entry_id") REFERENCES "app_time_entry"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "app_project_invoice_entry" ADD CONSTRAINT "app_project_invoice_entry_B8SyBDPQHi6c_fkey" FOREIGN KEY ("invoice_id") REFERENCES "app_project_invoice"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "app_invloo_account" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "app_invloo_client" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "app_project_billing" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "app_project_invoice" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "app_project_invoice_entry" ENABLE ROW LEVEL SECURITY;
