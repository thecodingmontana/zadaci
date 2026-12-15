import assert from "node:assert/strict";
import { test } from "node:test";
import { mergeSave, swapId } from "./outbox-rules.ts";

test("a task made offline: its subtasks and edits follow it to the server's id", () => {
	const sub = { slug: "w", input: { parentId: "offline-1-ab", title: "Sub" } };
	assert.deepEqual(swapId(sub, "offline-1-ab", "T9"), {
		slug: "w",
		input: { parentId: "T9", title: "Sub" },
	});
	assert.deepEqual(
		swapId({ ids: ["a", "offline-1-ab"] }, "offline-1-ab", "T9"),
		{
			ids: ["a", "T9"],
		},
	);
});

test("saves of one page made offline become one, keeping its first version", () => {
	const first = {
		id: "n",
		baseUpdatedAt: "v1",
		patch: { title: "A", content: "x" },
	};
	const later = { id: "n", baseUpdatedAt: "v1", patch: { content: "xy" } };
	assert.deepEqual(mergeSave(first, later), {
		id: "n",
		baseUpdatedAt: "v1",
		patch: { title: "A", content: "xy" },
	});
});
