import assert from "node:assert/strict";
import { test } from "node:test";
import { parseQuick } from "./quick-add";

// 2026-12-09 is a Wednesday
const ctx = {
	today: "2026-12-09",
	projects: [
		{ id: "p1", title: "Website", key: "WEB" },
		{ id: "p2", title: "Mobile app", key: "APP" },
	],
	members: [
		{ id: "m1", name: "Grace Hopper" },
		{ id: "m2", name: "Alan Turing" },
	],
};
const q = (text: string) => parseQuick(text, ctx);

test("the example: a date, a time, a project and a person", () => {
	assert.deepEqual(q("Ship the pricing page tomorrow 3pm #web @grace "), {
		title: "Ship the pricing page 3pm ",
		set: { projectId: "p1", assigneeId: "m1", dueDate: "2026-12-10" },
	});
});

test("dates: weekdays come next, past month days roll to next year", () => {
	assert.equal(q("x fri ").set.dueDate, "2026-12-11");
	assert.equal(
		q("x wednesday ").set.dueDate,
		"2026-12-16",
		"today's weekday means next week's",
	);
	assert.equal(q("x next week ").set.dueDate, "2026-12-14");
	assert.equal(q("x in 3 days ").set.dueDate, "2026-12-12");
	assert.equal(q("x dec 24 ").set.dueDate, "2026-12-24");
	assert.equal(q("x 3 jan ").set.dueDate, "2027-01-03");
	assert.equal(q("x feb 30 ").set.dueDate, undefined, "not a real day");
});

test("only finished, known tokens count; the rest stays in the title", () => {
	assert.deepEqual(q("Fix #we"), { title: "Fix #we", set: {} }, "still typing");
	assert.deepEqual(q("Fix #nope @nobody !soon monster "), {
		title: "Fix #nope @nobody !soon monster ",
		set: {},
	});
	assert.deepEqual(q("Fix it !1 #mobile @alan "), {
		title: "Fix it ",
		set: { priority: "urgent", projectId: "p2", assigneeId: "m2" },
	});
});
