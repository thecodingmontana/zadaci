import assert from "node:assert/strict";
import { test } from "node:test";
import { levelOf, taskXp, totalXp } from "./xp";

test("a task is worth more when urgent or big", () => {
	assert.equal(taskXp("none", null), 10);
	assert.equal(taskXp("urgent", "2d"), 35);
	assert.equal(taskXp("high", "30m"), 15);
});

test("each day is capped at 100", () => {
	const day = (d: string, n: number) =>
		Array.from({ length: n }, () => ({ day: d, xp: 35 }));
	assert.equal(
		totalXp([...day("2026-12-01", 5), ...day("2026-12-02", 1)]),
		135,
	);
});

test("levels: 0, 50, 150, 300…", () => {
	assert.deepEqual(levelOf(0), { level: 1, from: 0, to: 50 });
	assert.deepEqual(levelOf(149), { level: 2, from: 50, to: 150 });
	assert.deepEqual(levelOf(150), { level: 3, from: 150, to: 300 });
});
