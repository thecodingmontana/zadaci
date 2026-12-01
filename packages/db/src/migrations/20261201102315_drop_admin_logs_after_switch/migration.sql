-- The first drop ran early (a branch build migrated production) and the tables were put back
-- for the code still live then; this removes them once the monorepo is deployed.
DROP TABLE IF EXISTS "app_error_log";--> statement-breakpoint
DROP TABLE IF EXISTS "app_job_run";
