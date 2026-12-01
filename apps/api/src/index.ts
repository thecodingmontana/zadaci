// Vercel's entry: the bundle `bun run build` makes (src/bundle.ts). `bun run dev` uses dev.ts.
// Vercel's Elysia preset looks for an entry that imports elysia; the bundle keeps elysia as an
// import, so this is the same class the app was built with.
import { Elysia } from "elysia";
import { app } from "../dist/api.js";

if (!(app instanceof Elysia))
	throw new Error("dist/api.js isn't the Elysia app");

export default app;
