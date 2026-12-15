import assert from "node:assert/strict";
import { test } from "node:test";
import { bool, oneOf, search, str, strs } from "./search";

test("search params keep good values and drop the rest", () => {
	const read = search((s) => ({
		q: str(s.q, 5),
		tab: oneOf(s.tab, ["a", "b"] as const),
		fav: bool(s.fav),
		tags: strs(s.tags),
	}));
	assert.deepEqual(read({ q: "hi", tab: "b", fav: true, tags: ["x"] }), {
		q: "hi",
		tab: "b",
		fav: true,
		tags: ["x"],
	});
	assert.deepEqual(read({ q: "toolong", tab: "c", fav: "yes", tags: [1] }), {
		q: undefined,
		tab: undefined,
		fav: undefined,
		tags: undefined,
	});
	assert.equal(str(42), undefined);
});
