import { sentryVitePlugin } from "@sentry/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { devtools } from "@tanstack/devtools-vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import babel from "@rolldown/plugin-babel";
import viteReact, { reactCompilerPreset } from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import { defineConfig } from "vite";

// The API (apps/api) answers /api/* and /.well-known/*. The browser only ever sees this site's
// address, so cookies, OAuth and MCP addresses stay on one origin: Vite forwards them in dev,
// Vercel rewrites them in production (nitro turns these proxy rules into Vercel rewrites).
const API_URL = (process.env.API_URL ?? "http://localhost:3001").replace(
	/\/$/,
	"",
);

// one id per build, in both the browser code and /version.json: an open tab (or the installed
// app) that differs from the server knows a new version is out and offers to reload
const BUILD = process.env.VERCEL_GIT_COMMIT_SHA ?? `dev-${Date.now()}`;

const config = defineConfig({
	// one .env.local at the repository root for every app
	envDir: "../..",
	resolve: { tsconfigPaths: true },
	define: { __BUILD__: JSON.stringify(BUILD) },
	server: {
		proxy: {
			"/api": { target: API_URL, xfwd: true },
			"/.well-known": { target: API_URL, xfwd: true },
		},
	},
	plugins: [
		devtools(),
		nitro({
			rollupConfig: { external: [/^@sentry\//] },
			routeRules: {
				"/api/**": { proxy: `${API_URL}/api/**` },
				"/.well-known/**": { proxy: `${API_URL}/.well-known/**` },
			},
			// next to the API and its database (Supabase eu-central-1)
			vercel: { functions: { regions: ["fra1"] } },
		}),
		tailwindcss(),
		tanstackStart({
			// the router keeps a route's pendingComponent in the main bundle by default, which pulled the
			// whole sidebar (command menu, new task, modals) into every page's first load
			router: {
				codeSplittingOptions: {
					defaultBehavior: [
						["component", "pendingComponent"],
						["errorComponent"],
						["notFoundComponent"],
					],
				},
			},
		}),
		viteReact(),
		// the React Compiler memoises components and hooks, so they stop re-rendering for nothing
		babel({ presets: [reactCompilerPreset()] }),
		// on Vercel (which has the token), source maps go to Sentry and are deleted, never served:
		// crashes in Sentry then show the real file and line
		!!process.env.SENTRY_AUTH_TOKEN &&
			sentryVitePlugin({
				org: "the-goods-lab-bs",
				project: "zadaci-web",
				authToken: process.env.SENTRY_AUTH_TOKEN,
				telemetry: false,
			}),
	],
});

export default config;
