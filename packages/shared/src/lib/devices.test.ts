import assert from "node:assert/strict";
import { test } from "node:test";
import { describeDevice } from "./devices.ts";

test("devices: browser and system, the phone app, and nothing", () => {
	assert.deepEqual(
		describeDevice("Mozilla/5.0 (Linux; Android 14) Chrome/131.0 Mobile"),
		{ label: "Chrome on Android", icon: "icon-[logos--chrome]", app: false },
	);
	// Edge also says Chrome: the first match wins
	assert.equal(
		describeDevice("Mozilla/5.0 (Windows NT 10.0) Chrome/131 Edg/131").label,
		"Edge on Windows",
	);
	assert.deepEqual(describeDevice("okhttp/4.12.0"), {
		label: "Zadaci app on Android",
		icon: "icon-[solar--smartphone-linear]",
		app: true,
	});
	assert.equal(describeDevice(null).label, "Unknown device");
});
