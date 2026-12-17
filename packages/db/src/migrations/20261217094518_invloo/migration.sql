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
CREATE TABLE "app_project_invoice" (
	"id" varchar(16) PRIMARY KEY,
	"project_id" varchar(16) NOT NULL,
	"workspace" text NOT NULL,
	"invoice_id" text NOT NULL,
	"link" text NOT NULL,
	"created_by" varchar(16),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "project_invoice_project_idx" ON "app_project_invoice" ("project_id");--> statement-breakpoint
ALTER TABLE "app_invloo_account" ADD CONSTRAINT "app_invloo_account_user_id_app_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "app_user"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "app_project_invoice" ADD CONSTRAINT "app_project_invoice_project_id_app_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "app_project"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "app_project_invoice" ADD CONSTRAINT "app_project_invoice_created_by_app_user_id_fkey" FOREIGN KEY ("created_by") REFERENCES "app_user"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "app_invloo_account" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "app_invloo_client" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "app_project_invoice" ENABLE ROW LEVEL SECURITY;
