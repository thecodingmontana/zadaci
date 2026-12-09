CREATE TABLE "app_inbound_email" (
	"email_id" varchar(64),
	"token" varchar(24),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "app_inbound_email_pkey" PRIMARY KEY("email_id","token")
);
--> statement-breakpoint
CREATE UNIQUE INDEX "tag_workspace_name_idx" ON "app_tag" ("workspace_id",lower("name")) WHERE "deleted_at" is null;