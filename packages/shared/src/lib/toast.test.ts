import assert from "node:assert/strict";
import { test } from "node:test";
import { getSnapshot, toast } from "./toast";

test("a promise toast loads, then becomes the outcome with its default duration", async () => {
	const done = toast.promise(Promise.resolve(3), {
		loading: "Saving",
		success: (n) => `Saved ${n}`,
		error: "Couldn't save",
	});
	const [loading] = getSnapshot();
	assert.equal(loading.type, "pending");
	assert.equal(loading.duration, 0, "a pending toast waits");
	await done;
	await new Promise((r) => setTimeout(r));
	const [saved] = getSnapshot();
	assert.equal(saved.id, loading.id, "the same toast, updated");
	assert.equal(saved.title, "Saved 3");
	assert.equal(saved.type, "success");
	assert.ok(saved.duration > 0);
	toast.dismiss(saved.id);
	assert.equal(getSnapshot().length, 0);
});
