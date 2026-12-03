import assert from "node:assert/strict";
import { test } from "node:test";
import { readStored } from "./stored.ts";

test("a remembered setting reads back as it was saved", () => {
	assert.equal(readStored(null, "month"), "month");
	// older versions saved a single choice as bare text
	assert.equal(readStored("week", "month"), "week");
	assert.equal(readStored('"week"', "month"), "week");
	assert.deepEqual(readStored('["todo"]', []), ["todo"]);
	// a field added since keeps its default; saved ones win
	assert.deepEqual(
		readStored('{"zoom":"month"}', { zoom: "week", group: "status" }),
		{
			zoom: "month",
			group: "status",
		},
	);
});
