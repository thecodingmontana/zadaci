import assert from "node:assert/strict";
import { test } from "node:test";
import { focusClock, LENGTHS } from "./focus";

test("the focus clock counts a session down, a resumed stopwatch up, and shows a pause", () => {
	const now = Date.parse("2026-12-09T10:00:00Z");
	const base = { rest: null, paused: null, carry: null, lengths: LENGTHS, now };
	const focus = focusClock({
		...base,
		timer: {
			taskId: "t",
			startedAt: "2026-12-09T09:50:00Z",
			focusUntil: "2026-12-09T10:15:00Z",
		},
	});
	assert.deepEqual(focus, {
		phase: "focus",
		long: false,
		seconds: 900,
		total: 1500,
	});
	const watch = focusClock({
		...base,
		carry: { taskId: "t", seconds: 30 },
		timer: { taskId: "t", startedAt: "2026-12-09T09:59:00Z" },
	});
	assert.equal(watch.seconds, 90);
	assert.equal(watch.total, 0);
	const paused = focusClock({
		...base,
		timer: null,
		paused: { kind: "break", left: 120, long: true },
	});
	assert.deepEqual(paused, {
		phase: "break",
		long: true,
		seconds: 120,
		total: 900,
	});
});
