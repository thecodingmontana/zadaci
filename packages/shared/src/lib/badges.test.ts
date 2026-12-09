import assert from "node:assert/strict";
import { test } from "node:test";
import { longestRun } from "./badges";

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
