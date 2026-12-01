import { checkRegions } from "./lib/deploy-region";
import { env } from "./env";
import { log } from "./evlog";

// Runs on every deploy (`build`): stop if the database isn't next to the server, and bring a
// production database up to date before the new API goes live. Previews share that database,
// so only production builds of main migrate: Vercel can build another branch as "production"
// (a new project's first deploy did), and that must never change the live database.
checkRegions(env.DATABASE_URL);

if (env.VERCEL_ENV === "production" && env.VERCEL_GIT_COMMIT_REF === "main") {
	const { migrate } = await import("drizzle-orm/postgres-js/migrator");
	const { db, driver } = await import("@zadaci/db");
	await migrate(db, {
		migrationsFolder: new URL(
			"../../../packages/db/src/migrations",
			import.meta.url,
		).pathname,
	});
	await driver.end();
	log.info({ predeploy: { migrations: "applied" } });
}
