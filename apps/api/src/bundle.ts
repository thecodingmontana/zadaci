// The API deploys as one self-contained file: our code, the @zadaci/* workspace packages and
// every npm package bundled together. Vercel's file tracing kept missing packages that publish
// a separate Node build (it copied that one; Bun loads the other). sharp stays outside: it
// ships native binaries, and tracing copies those.
const result = await Bun.build({
	entrypoints: [new URL("./api.ts", import.meta.url).pathname],
	outdir: new URL("../dist", import.meta.url).pathname,
	target: "bun",
	external: ["sharp"],
});
if (!result.success) {
	for (const log of result.logs) console.error(log);
	process.exit(1);
}
// Vercel type-checks src/index.ts, which imports the bundle: say what it exports
await Bun.write(
	new URL("../dist/api.d.ts", import.meta.url),
	'import type { Elysia } from "elysia";\nexport declare const app: Elysia;\n',
);
console.log(`[bundle] ${result.outputs.map((o) => o.path).join(", ")}`);
