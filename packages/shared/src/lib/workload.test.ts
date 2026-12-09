import assert from "node:assert/strict";
import { test } from "node:test";
import { estimateHours, weeklyLoad } from "./workload";

test("estimates in hours", () => {
	assert.equal(estimateHours("30m"), 0.5);
	assert.equal(estimateHours("2h"), 2);
	assert.equal(estimateHours("1d"), 8);
	assert.equal(estimateHours(null), 0);
	assert.equal(estimateHours("soon"), 0);
});

test("weekly load: by due week, overdue in this week, done and others' tasks left out", () => {
	const now = new Date(2026, 11, 9); // Wednesday 9 Dec 2026
	const t = (o: Partial<Parameters<typeof weeklyLoad>[0][number]>) => ({
		assigneeId: "a",
		status: "todo",
		dueDate: null,
		estimate: null,
		...o,
	});
	const rows = weeklyLoad(
		[
			t({ dueDate: "2026-12-07", estimate: "1d" }), // Monday this week
			t({ dueDate: "2026-11-20", estimate: "2h" }), // overdue: this week
			t({ dueDate: "2026-12-14", estimate: "4h" }), // next Monday
			t({ dueDate: "2026-12-16" }), // next week, no estimate
			t({ dueDate: "2027-03-01", estimate: "5d" }), // beyond the view
			t({ dueDate: "2026-12-08", status: "completed", estimate: "8d" }),
			t({ assigneeId: "b", dueDate: "2026-12-08", estimate: "1h" }),
			t({ assigneeId: null, dueDate: "2026-12-08", estimate: "1h" }),
			t({}), // no date
		],
		["a"],
		4,
		now,
	);
	const a = rows.get("a");
	assert.ok(a);
	assert.deepEqual(
		a.weeks.map((w) => [w.start.getDate(), w.hours, w.tasks]),
		[
			[7, 10, 2],
			[14, 4, 2],
			[21, 0, 0],
			[28, 0, 0],
		],
	);
	assert.equal(a.undated, 1);
});
