const path = require("node:path");
const { getSentryExpoConfig } = require("@sentry/react-native/metro");
const { withUniwindConfig } = require("uniwind/metro");

// Expo sets up the pnpm monorepo itself (Sentry's version of its config also gives each bundle a
// debug id, so crash reports map back to the source); Uniwind compiles the Tailwind classes.
const config = getSentryExpoConfig(__dirname);
// the note editor's code blocks: a "shiki" with only the website's languages and themes
const lite = path.join(__dirname, "src/notes/shiki-lite.ts");
const resolve = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, name, platform) =>
	name === "shiki" &&
	context.originModulePath.includes("tiptap-extension-code-block-shiki")
		? { type: "sourceFile", filePath: lite }
		: (resolve ?? context.resolveRequest)(context, name, platform);

module.exports = withUniwindConfig(config, {
	cssEntryFile: "./src/global.css",
	dtsFile: "./src/uniwind-types.d.ts",
});
