import assert from "node:assert/strict";
import { test } from "node:test";
import { calendarWeeks, localDay, streak } from "./streak";

test("counts back from today, or from yesterday while today is open", () => {
	assert.equal(
		streak(["2026-12-07", "2026-12-08", "2026-12-09"], "2026-12-09").days,
		3,
	);
	const open = streak(["2026-12-07", "2026-12-08"], "2026-12-09");
	assert.equal(open.days, 2);
	assert.equal(open.activeToday, false);
	assert.equal(
		streak(["2026-12-06"], "2026-12-09").days,
		0,
		"two days off ends it",
	);
	assert.equal(streak([], "2026-12-09").days, 0);
});

test("one freeze a week covers a single day off", () => {
	// Wed 9th today; Mon 7th off, inside the week of Mon 7th
	const s = streak(
		["2026-12-05", "2026-12-06", "2026-12-08", "2026-12-09"],
		"2026-12-09",
	);
	assert.equal(s.days, 4);
	assert.deepEqual(s.frozen, ["2026-12-07"]);
	assert.equal(s.freezeLeft, false);
	// a second day off in the same week ends it there
	const twice = streak(
		["2026-12-07", "2026-12-09", "2026-12-11", "2026-12-12"],
		"2026-12-12",
	);
	assert.equal(twice.days, 3);
	assert.deepEqual(twice.frozen, ["2026-12-10"]);
	// a day off in last week used last week's freeze; this week's is left
	const last = streak(["2026-12-04", "2026-12-06", "2026-12-07"], "2026-12-07");
	assert.equal(last.days, 3);
	assert.equal(last.freezeLeft, true);
});

test("today in a time zone", () => {
	const now = new Date("2026-12-09T23:30:00Z");
	assert.equal(localDay("UTC", now), "2026-12-09");
	assert.equal(localDay("Africa/Nairobi", now), "2026-12-10");
	assert.equal(localDay("Not/AZone", now), "2026-12-09");
});

test("the calendar: 12 Monday-to-Sunday weeks ending in today's", () => {
	// 2026-12-09 is a Wednesday
	const weeks = calendarWeeks("2026-12-09");
	assert.equal(weeks.length, 12);
	assert.deepEqual(weeks.at(-1), [
		"2026-12-07",
		"2026-12-08",
		"2026-12-09",
		"2026-12-10",
		"2026-12-11",
		"2026-12-12",
		"2026-12-13",
	]);
	assert.equal(weeks[0]?.[0], "2026-09-21", "eleven Mondays earlier");
});
