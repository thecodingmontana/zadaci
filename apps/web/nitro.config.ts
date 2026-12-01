import { defineConfig } from "nitro";
import evlog from "evlog/nitro/v3";

// Nitro settings vite.config.ts doesn't set: evlog logs each server-rendered request once
// (asyncContext lets it find the request's logger)
export default defineConfig({
	experimental: {
		asyncContext: true,
	},
	modules: [evlog()],
});
