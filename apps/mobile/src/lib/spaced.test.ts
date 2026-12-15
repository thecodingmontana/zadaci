import assert from "node:assert/strict";
import { test } from "node:test";
import { spaced } from "./spaced.ts";

test("a burst of live updates is one refresh, and none while the app is in the background", (t) => {
	t.mock.timers.enable({ apis: ["setTimeout"] });
	let runs = 0;
	let active = true;
	const call = spaced(
		() => runs++,
		() => active,
		3000,
		() => Date.now(),
	);
	call();
	call();
	call();
	t.mock.timers.tick(400);
	assert.equal(runs, 1);
	active = false;
	call();
	t.mock.timers.tick(5000);
	assert.equal(runs, 1, "nothing in the background");
	active = true;
	call.shown();
	t.mock.timers.tick(5000);
	assert.equal(runs, 2, "caught up once on coming back");
	call.shown();
	t.mock.timers.tick(5000);
	assert.equal(runs, 2);
});
