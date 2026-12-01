import { builtinModules } from "node:module";
import pkg from "../package.json";

// The API deploys as one file: our own code (src and the @zadaci/* workspace packages, which
// are TypeScript) is bundled in, npm packages stay imports that Vercel's file tracing copies.
// Those must be this package's own dependencies, or the deployed function can't find them.
const undeclared = new Set<string>();
const result = await Bun.build({
	entrypoints: [new URL("./api.ts", import.meta.url).pathname],
	outdir: new URL("../dist", import.meta.url).pathname,
	target: "bun",
	plugins: [
		{
			name: "external-npm-packages",
			setup(build) {
				build.onResolve({ filter: /^[^./]/ }, ({ path }) => {
					if (path.startsWith("@zadaci/") || path.startsWith("node:")) return;
					const name = path.replace(/^(@[^/]+\/[^/]+|[^/@]+).*/, "$1");
					if (!(name in pkg.dependencies) && !builtinModules.includes(name))
						undeclared.add(name);
					return { path, external: true };
				});
			},
		},
	],
});
if (undeclared.size) {
	console.error(
		`[bundle] add to apps/api dependencies: ${[...undeclared].join(", ")}`,
	);
	process.exit(1);
}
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
