const { getSentryExpoConfig } = require("@sentry/react-native/metro");
const { withUniwindConfig } = require("uniwind/metro");

// Expo sets up the pnpm monorepo itself (Sentry's version of its config also gives each bundle a
// debug id, so crash reports map back to the source); Uniwind compiles the Tailwind classes.
module.exports = withUniwindConfig(getSentryExpoConfig(__dirname), {
	cssEntryFile: "./src/global.css",
	dtsFile: "./src/uniwind-types.d.ts",
});
