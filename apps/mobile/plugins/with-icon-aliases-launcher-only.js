const { withAndroidManifest } = require("expo/config-plugins");

// listed before expo-alternate-app-icons in app.json so it runs after it. That plugin copies the app's link filters onto each icon alias, so a join link
// would offer Zadaci twice (MainActivity keeps them). The aliases only need to be launchers.
module.exports = (config) =>
	withAndroidManifest(config, (config) => {
		const app = config.modResults.manifest.application?.[0];
		for (const alias of app?.["activity-alias"] ?? [])
			alias["intent-filter"] = (alias["intent-filter"] ?? []).filter((f) =>
				f.category?.some(
					(c) => c.$["android:name"] === "android.intent.category.LAUNCHER",
				),
			);
		return config;
	});
