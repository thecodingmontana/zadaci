// Vercel's entry: the self-contained bundle `bun run build` makes (src/bundle.ts). `bun run dev`
// uses dev.ts. Vercel's Elysia preset looks for an entry that imports elysia: a type import
// satisfies it without loading a second copy next to the bundled one.
import type { Elysia } from "elysia";

// Bun's resolve errors print as `{}`: name the module that failed, for the function logs
const { app } = await import("../dist/api.js").catch((error) => {
	const { message, specifier, referrer } = error as Record<string, unknown>;
	console.error("[startup]", message, { specifier, referrer });
	throw error;
});

export default app satisfies Elysia;
