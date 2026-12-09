import assert from "node:assert/strict";
import { test } from "node:test";
import { longestRun, weekLines } from "./badges";

test("longestRun counts the longest stretch of consecutive days", () => {
	assert.equal(longestRun([]), 0);
	assert.equal(longestRun(["2026-12-01", "2026-12-01"]), 1);
	assert.equal(
		longestRun([
			"2026-12-05",
			"2026-11-30",
			"2026-12-01",
			"2026-12-02",
			"2026-12-04",
		]),
		3,
	);
	assert.equal(longestRun(["2026-02-27", "2026-02-28", "2026-03-01"]), 3);
});

test("weekLines says what happened, and nothing for a quiet week", () => {
	const quiet = {
		tasksDone: 0,
		focusSeconds: 0,
		focusSessions: 0,
		streakDays: 4,
		badges: [],
	};
	assert.deepEqual(
		weekLines(quiet),
		[],
		"a streak alone isn't a week worth a card",
	);
	assert.deepEqual(
		weekLines({
			tasksDone: 1,
			focusSeconds: 5400,
			focusSessions: 3,
			streakDays: 9,
			badges: ["streak7", "nope"],
		}),
		[
			"1 task finished",
			"1h 30m of focus in 3 sessions",
			"A 9-day streak",
			"New badge: 7-day streak",
		],
	);
	assert.deepEqual(
		weekLines({ ...quiet, tasksDone: 2, streakDays: null, badges: null }),
		["2 tasks finished"],
	);
});
