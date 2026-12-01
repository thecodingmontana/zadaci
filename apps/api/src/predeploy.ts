import { checkRegions } from "./lib/deploy-region";

// Runs on every deploy (`build`): stop if the database isn't next to the server, and bring a
// production database up to date before the new API goes live. Previews share that database,
// so only production migrates.
checkRegions(process.env.DATABASE_URL);

if (process.env.VERCEL_ENV === "production") {
	const { migrate } = await import("drizzle-orm/postgres-js/migrator");
	const { db, driver } = await import("@zadaci/db");
	await migrate(db, {
		migrationsFolder: new URL(
			"../../../packages/db/src/migrations",
			import.meta.url,
		).pathname,
	});
	await driver.end();
	console.log("[predeploy] database migrations applied");
}
