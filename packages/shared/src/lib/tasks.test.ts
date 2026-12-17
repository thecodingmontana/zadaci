import assert from "node:assert/strict";
import { test } from "node:test";
import { inlineMarks, linkHtml, nextDue } from "./tasks";

test("typed **bold** and *italic* become real formatting", () => {
	assert.equal(inlineMarks("make it **bold** now"), "make it <b>bold</b> now");
	assert.equal(
		inlineMarks("*slanted* and _also_"),
		"<i>slanted</i> and <i>also</i>",
	);
	assert.equal(inlineMarks("<p>**a** b</p>"), "<p><b>a</b> b</p>");
});

test("asterisks and underscores that aren't marks stay as typed", () => {
	assert.equal(inlineMarks("2 * 3 * 4"), "2 * 3 * 4");
	assert.equal(inlineMarks("snake_case_name"), "snake_case_name");
	assert.equal(inlineMarks("**open <b>tag</b>**"), "**open <b>tag</b>**");
});

test("repeats: monthly keeps its day of the month, and a late one catches up", () => {
	const d = (s: string) => new Date(`${s}T00:00:00Z`);
	const day = (x: Date) => x.toISOString().slice(0, 10);
	const today = d("2026-01-15");
	assert.equal(day(nextDue(d("2026-01-31"), "Monthly", today)), "2026-02-28");
	assert.equal(day(nextDue(d("2026-02-28"), "Monthly", today)), "2026-03-28");
	assert.equal(day(nextDue(d("2026-01-14"), "Weekly", today)), "2026-01-21");
	// done a month late: the next one is due on or after today, not 32 days in the past
	assert.equal(day(nextDue(d("2025-12-10"), "Daily", today)), "2026-01-15");
	assert.equal(day(nextDue(d("2025-11-30"), "Monthly", today)), "2026-01-30");
});

test("a link becomes a safe, clickable paragraph", () => {
	assert.equal(
		linkHtml("https://invloo.thegoodslab.tech/i/1?a=1&b=2"),
		'<p><a href="https://invloo.thegoodslab.tech/i/1?a=1&amp;b=2">https://invloo.thegoodslab.tech/i/1?a=1&amp;b=2</a></p>',
	);
	assert.ok(!linkHtml('https://x.test/"><script>').includes('"><'));
	assert.throws(() => linkHtml("javascript:alert(1)"));
});
