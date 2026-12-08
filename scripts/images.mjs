// Landing screenshots in every size the site serves (see ThemedPicture in
// apps/web/src/components/home/reveal.tsx): for each <name>-<light|dark>.webp in public/landing and
// public/app, an AVIF at full width and an AVIF and WebP at half width. Run after replacing a screenshot.
import { readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

// sharp is the API's dependency (it squares uploads), so borrow it from there
const sharp = createRequire(
	new URL("../apps/api/package.json", import.meta.url),
)("sharp");
const pub = new URL("../apps/web/public/", import.meta.url).pathname;

for (const dir of ["landing", "app"]) {
	for (const file of readdirSync(join(pub, dir))) {
		if (!/^[a-z-]+-(light|dark)\.webp$/.test(file)) continue;
		const src = join(pub, dir, file);
		const base = src.replace(/\.webp$/, "");
		const { width } = await sharp(src).metadata();
		const half = Math.round(width / 2);
		await sharp(src).avif({ quality: 55, effort: 7 }).toFile(`${base}.avif`);
		await sharp(src)
			.resize(half)
			.avif({ quality: 55, effort: 7 })
			.toFile(`${base}-${half}.avif`);
		await sharp(src)
			.resize(half)
			.webp({ quality: 82, effort: 6 })
			.toFile(`${base}-${half}.webp`);
		console.log(`${dir}/${file}: ${width}w and ${half}w`);
	}
}
