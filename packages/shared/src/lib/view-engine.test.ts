import assert from "node:assert/strict";
import {
	applyView,
	DEFAULT_VIEW,
	groupTasks,
	isOverdue,
	matchFilter,
	myTaskGroups,
	orderBetween,
	planDrop,
	sortTasks,
	type ViewTask,
} from "./view-engine";

const today = new Date("2026-10-16T12:00:00");
const t = (over: Partial<ViewTask>): ViewTask => ({
	id: "t",
	key: "WEB-1",
	name: "Task",
	status: "todo",
	priority: "none",
	assigneeId: null,
	projectId: "p1",
	dueDate: null,
	startDate: null,
	labels: [],
	estimate: null,
	sortOrder: 1,
	createdAt: "2026-10-10T00:00:00Z",
	updatedAt: "2026-10-16T08:00:00",
	...over,
});

const late = t({
	id: "a",
	dueDate: "2026-10-14",
	name: "Late",
	priority: "high",
	sortOrder: 2,
});
const soon = t({
	id: "b",
	dueDate: "2026-10-20",
	name: "Soon",
	labels: ["bug"],
	sortOrder: 1,
});
const doneLate = t({
	id: "c",
	dueDate: "2026-10-01",
	status: "completed",
	sortOrder: 3,
});
const none = t({ id: "d", assigneeId: "m1", sortOrder: 4 });

assert.equal(isOverdue(late, today), true);
assert.equal(
	isOverdue(doneLate, today),
	false,
	"finished tasks are never overdue",
);
assert.equal(
	matchFilter(late, { f: "due", op: "is", v: ["overdue"] }, today),
	true,
);
assert.equal(
	matchFilter(soon, { f: "due", op: "is", v: ["week"] }, today),
	true,
);
assert.equal(
	matchFilter(none, { f: "due", op: "is", v: ["nodate"] }, today),
	true,
);
assert.equal(
	matchFilter(soon, { f: "labels", op: "not", v: ["bug"] }, today),
	false,
);
assert.equal(
	matchFilter(late, { f: "assignee", op: "is", v: ["none"] }, today),
	true,
);
assert.equal(
	matchFilter(late, { f: "updated", op: "is", v: ["1"] }, today),
	true,
);

const all = [late, soon, doneLate, none];
assert.deepEqual(
	applyView(all, DEFAULT_VIEW, {}, today).map((x) => x.id),
	["b", "a", "c", "d"],
	"manual order",
);
assert.deepEqual(
	applyView(
		all,
		{ ...DEFAULT_VIEW, sort: { f: "due", dir: 1 } },
		{},
		today,
	).map((x) => x.id),
	["c", "a", "b", "d"],
	"due first, no date last",
);
assert.deepEqual(
	applyView(all, { ...DEFAULT_VIEW, q: "lat" }, {}, today).map((x) => x.id),
	["a"],
);

const byStatus = groupTasks(all, "status");
assert.equal(byStatus.length, 5, "every status column shows, even empty");
// a status with no column of its own (abandoned) still shows: in Backlog, as its icon says
assert.deepEqual(
	groupTasks([t({ id: "dropped", status: "abandoned" })], "status")
		.filter((g) => g.tasks.length)
		.map((g) => g.key),
	["idea"],
);
// grouping by due date places every task: one finished after its date goes under Overdue
assert.ok(
	groupTasks(all, "due", { today })
		.find((g) => g.key === "overdue")
		?.tasks.includes(doneLate),
	"a late finished task isn't lost",
);
assert.deepEqual(
	byStatus.find((g) => g.key === "completed")?.tasks.map((x) => x.id),
	["c"],
);
const byAssignee = groupTasks(all, "assignee", {
	members: [
		{ id: "m1", name: "Ana" },
		{ id: "m2", name: "Ben" },
	],
});
assert.deepEqual(
	byAssignee.map((g) => g.key),
	["m1", "none"],
	"empty people groups hide",
);
assert.deepEqual(byAssignee[1]?.set, { assigneeId: null });
// a task with two people shows under both
assert.deepEqual(
	groupTasks(
		[t({ id: "pair", assigneeId: "m1", assigneeIds: ["m1", "m2"] })],
		"assignee",
		{
			members: [
				{ id: "m1", name: "Ana" },
				{ id: "m2", name: "Ben" },
			],
		},
	).map((g) => [g.key, g.tasks.map((x) => x.id)]),
	[
		["m1", ["pair"]],
		["m2", ["pair"]],
	],
);

assert.equal(orderBetween(1, 2), 1.5);
assert.equal(orderBetween(undefined, 1), 0);
assert.equal(orderBetween(4, undefined), 5);

// drag and drop: reorder inside a group, or move into another and take its value
const cols = groupTasks(
	applyView([late, soon, none], DEFAULT_VIEW, {}, today),
	"status",
);
assert.deepEqual(
	planDrop(cols, "d", "todo", "todo", "b"),
	{ sortOrder: 0, set: {} },
	"to the top, before b (1)",
);
assert.equal(
	planDrop(cols, "b", "todo", "todo", "b"),
	null,
	"dropped on itself",
);
assert.deepEqual(
	planDrop(cols, "b", "todo", "completed", "grp:completed"),
	{ sortOrder: 1, set: { status: "completed" } },
	"into an empty column",
);
// under another sort, a drop only changes group; newest-first manual order flips the neighbours
const byDue = { f: "due" as const, dir: 1 as const };
assert.equal(
	planDrop(cols, "d", "todo", "todo", "b", byDue),
	null,
	"no reorder by due",
);
assert.deepEqual(
	planDrop(cols, "b", "todo", "completed", "grp:completed", byDue),
	{
		set: { status: "completed" },
	},
);
assert.deepEqual(
	planDrop(cols, "d", "todo", "todo", "b", { f: "manual", dir: -1 }),
	{ sortOrder: 2, set: {} },
	"to the top of a descending list: above b (1)",
);
// estimates sort by size: 30m, 2h, 1d, then none
assert.deepEqual(
	sortTasks(
		[
			t({ id: "day", estimate: "1d" }),
			t({ id: "none" }),
			t({ id: "half", estimate: "30m" }),
			t({ id: "two", estimate: "2h" }),
		],
		{ f: "estimate", dir: 1 },
	).map((x) => x.id),
	["half", "two", "day", "none"],
);
console.log("view engine ok");

// My Tasks groups: overdue, today, upcoming (incl. no date) and completed
{
	const groups = myTaskGroups(
		[
			t({ id: "late", dueDate: "2026-10-10" }),
			t({ id: "now", dueDate: "2026-10-16" }),
			t({ id: "soon", dueDate: "2026-10-20" }),
			t({ id: "someday" }),
			t({ id: "done", status: "completed", dueDate: "2026-10-01" }),
		],
		today,
	);
	assert.deepEqual(
		groups.map((g) => [g.key, g.tasks.map((x) => x.id)]),
		[
			["overdue", ["late"]],
			["today", ["now"]],
			["upcoming", ["soon", "someday"]],
			["completed", ["done"]],
		],
	);
	assert.equal(groups[1]?.set.dueDate, "2026-10-16");
	assert.equal(groups[3]?.collapsed, true);
}
