import assert from "node:assert/strict";
import { test } from "node:test";
import { shareTarget } from "./capture";

test("a shared link becomes a bookmark, other text a task, nothing nothing", () => {
	assert.deepEqual(
		shareTarget("Look at this https://example.com/a?b=1 later"),
		{
			kind: "bookmark",
			url: "https://example.com/a?b=1",
		},
	);
	assert.deepEqual(shareTarget("  Call the printer\nabout invoices"), {
		kind: "task",
		title: "Call the printer",
	});
	assert.equal(shareTarget("   "), null);
});
