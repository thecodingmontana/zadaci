import fs from "node:fs";
import path from "node:path";
import { sql } from "drizzle-orm";
import { createError, createRequestLogger, initLogger } from "evlog";
import { db, driver as pool } from ".";

initLogger({ env: { service: "zadaci-db" } });

// one event for the whole reset: what it found, what it granted, what it cleared
const log = createRequestLogger({ operation: "db.clear" });

async function main() {
	if (!db.query || Object.keys(db.query).length === 0) {
		throw createError({
			message: "Schema not loaded",
			status: 500,
			why: "The Drizzle client has no tables",
			fix: "Check packages/db/src/index.ts passes the schema and relations",
		});
	}

	// Get current database role
	const result = await db.execute(sql.raw("SELECT current_user;"));
	const currentRole = (result[0] as { current_user: string }).current_user;
	log.set({ database: { role: currentRole } });

	// Drop drizzle schema (if it exists)
	await db.execute(sql.raw(`DROP SCHEMA IF EXISTS "drizzle" CASCADE;`));

	// Drop and recreate public schema
	await db.execute(sql.raw(`DROP SCHEMA IF EXISTS public CASCADE;`));
	await db.execute(sql.raw(`CREATE SCHEMA public;`));

	// Roles that need access: the connecting role + Supabase's API roles
	const rolesToGrant = Array.from(
		new Set([currentRole, "anon", "authenticated", "service_role"]),
	);

	log.set({ database: { grantedTo: rolesToGrant } });
	for (const role of rolesToGrant) {
		await db.execute(sql.raw(`GRANT USAGE ON SCHEMA public TO "${role}";`));
		await db.execute(
			sql.raw(
				`GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO "${role}";`,
			),
		);
		await db.execute(
			sql.raw(
				`GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO "${role}";`,
			),
		);
		await db.execute(
			sql.raw(
				`GRANT ALL PRIVILEGES ON ALL ROUTINES IN SCHEMA public TO "${role}";`,
			),
		);
		await db.execute(
			sql.raw(
				`ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO "${role}";`,
			),
		);
		await db.execute(
			sql.raw(
				`ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO "${role}";`,
			),
		);
		await db.execute(
			sql.raw(
				`ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON ROUTINES TO "${role}";`,
			),
		);
	}

	const migrationsDir = path.join(import.meta.dirname, "migrations");

	if (fs.existsSync(migrationsDir)) {
		for (const entry of fs.readdirSync(migrationsDir)) {
			fs.rmSync(path.join(migrationsDir, entry), {
				recursive: true,
				force: true,
			});
		}
		log.set({ migrations: { folder: migrationsDir, cleared: true } });
	} else {
		log.set({ migrations: { folder: migrationsDir, cleared: false } });
	}

	log.set({ outcome: "schemas dropped, privileges restored" });
}

main()
	.catch((error) => {
		log.error(error as Error);
		process.exitCode = 1;
	})
	.finally(async () => {
		log.emit();
		await pool.end();
	});
