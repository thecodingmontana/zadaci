import { config } from "dotenv";
import { defineConfig } from "drizzle-kit";

// the repo root holds the env files for every app
config({ path: ["../../.env.local", "../../.env"], quiet: true });

export default defineConfig({
	schema: "./src/schema.ts",
	out: "./src/migrations",
	dialect: "postgresql",
	verbose: true,
	breakpoints: true,
	// ssl comes from the URL (?sslmode=require) so local Postgres works without it
	dbCredentials: {
		url: process.env.DATABASE_URL!,
	},
});
