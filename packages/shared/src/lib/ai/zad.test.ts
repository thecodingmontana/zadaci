import assert from "node:assert/strict";
import { test } from "node:test";
import { itemsOf, splitMentions, stepLabel, withMentions } from "./zad";

test("Zad's steps: what a tool found, and how it reads", () => {
	const call = {
		name: "listTasks",
		output: JSON.stringify({
			tasks: [
				{
					id: "t1",
					key: "ZAD-1",
					title: "Ship",
					status: "In Progress",
					project: "App",
				},
			],
		}),
	};
	assert.deepEqual(itemsOf(call), [
		{
			kind: "task",
			id: "t1",
			label: "ZAD-1 Ship",
			status: "in_progress",
			sub: "App",
		},
	]);
	assert.deepEqual(
		itemsOf({ name: "listTasks", output: '{"error":"no"}' }),
		[],
	);
	assert.equal(
		stepLabel({ name: "searchItems", input: '{"query":"invoice"}' }, true),
		"Searched for “invoice”",
	);
});

test("@mentions: written into a message and read back out", () => {
	const alpha = { kind: "project" as const, id: "p1", label: "Alpha" };
	const launch = { kind: "project" as const, id: "p2", label: "Alpha launch" };
	const body = withMentions(" Plan @Alpha launch and @Alpha ", [alpha, launch]);
	assert.equal(
		body,
		"Plan @[Alpha launch](project:p2) and @[Alpha](project:p1)",
	);
	assert.deepEqual(splitMentions(body), [
		{ text: "Plan " },
		{ item: launch },
		{ text: " and " },
		{ item: alpha },
	]);
});
