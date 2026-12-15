import assert from "node:assert/strict";
import { test } from "node:test";
import { shouldRetry } from "./retry";

test("a dropped connection retries reads, and edits only when they never left", () => {
	const dropped = new TypeError("Failed to fetch");
	assert.equal(shouldRetry(dropped, false, true), true);
	assert.equal(shouldRetry(dropped, true, false), true);
	// online but failed: it may have reached the server, so an edit isn't sent twice
	assert.equal(shouldRetry(dropped, true, true), false);
});

test("the server's own answer is final", () => {
	const server = Object.assign(new Error("Response not successful"), {
		name: "ServerError",
	});
	assert.equal(shouldRetry(server, false, true), false);
	assert.equal(shouldRetry(server, true, false), false);
});
