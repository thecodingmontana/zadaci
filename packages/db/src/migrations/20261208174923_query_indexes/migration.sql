DROP INDEX "task_github_pr_task_idx";--> statement-breakpoint
CREATE INDEX "notification_unread_idx" ON "app_notification" ("user_id","workspace_id") WHERE read_at is null;--> statement-breakpoint
CREATE INDEX "bookmark_url_trgm_idx" ON "app_bookmark" USING gin ("url" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "bookmark_description_trgm_idx" ON "app_bookmark" USING gin ("description" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "bookmark_created_by_idx" ON "app_bookmark" ("created_by");--> statement-breakpoint
CREATE INDEX "chat_channel_task_idx" ON "app_chat_channel" ("task_id");--> statement-breakpoint
CREATE INDEX "chat_message_author_created_idx" ON "app_chat_message" ("author_id","created_at");--> statement-breakpoint
CREATE INDEX "task_github_comment_lower_repo_github" ON "app_task_github_comment" (lower("repo"),"github_id");--> statement-breakpoint
CREATE INDEX "task_github_issue_lower_repo_number" ON "app_task_github_issue" (lower("repo"),"number");--> statement-breakpoint
CREATE INDEX "note_created_by_idx" ON "app_note" ("created_by");--> statement-breakpoint
CREATE INDEX "tasks_description_trgm_idx" ON "app_tasks" USING gin ("description" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "tasks_archived_idx" ON "app_tasks" ("project_id") WHERE archived_at is not null and deleted_at is null and parent_task_id is null;