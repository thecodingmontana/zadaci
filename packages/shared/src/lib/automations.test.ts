import assert from "node:assert/strict";
import { test } from "node:test";
import { type Automation, automationProblem, firedBy } from "./automations";

const rule = (p: Partial<Automation>): Automation => ({
	id: "a",
	trigger: "status",
	triggerValue: "completed",
	action: "notify",
	actionValue: "lead",
	...p,
});

test("a rule fires on the status it names, and on labels newly added", () => {
	const done = rule({ id: "done" });
	const bug = rule({ id: "bug", trigger: "label", triggerValue: "bug" });
	const rules = [done, bug];
	const t = { status: "todo", labels: ["bug"] };
	assert.deepEqual(firedBy(rules, t, { ...t, status: "completed" }), [done]);
	// the label was already there: nothing new
	assert.deepEqual(firedBy(rules, t, { ...t, labels: ["bug", "qa"] }), []);
	assert.deepEqual(
		firedBy(rules, { status: "todo", labels: [] }, t).map((r) => r.id),
		["bug"],
	);
	// a save that changes nothing fires nothing
	assert.deepEqual(firedBy(rules, t, t), []);
});

test("rules are checked against real statuses, labels and members", () => {
	const ok = (p: Partial<Automation>) =>
		automationProblem(rule(p), ["bug"], ["m1"]);
	assert.equal(ok({}), null);
	assert.equal(ok({ action: "assign", actionValue: "m1" }), null);
	assert.equal(ok({ action: "notify", actionValue: "m1" }), null);
	assert.ok(ok({ action: "assign", actionValue: "nobody" }));
	assert.ok(ok({ triggerValue: "nope" }));
	assert.ok(ok({ trigger: "label", triggerValue: "feature" }));
	assert.ok(ok({ action: "priority", actionValue: "huge" }));
	assert.ok(ok({ action: "status", actionValue: "completed" }));
	assert.equal(ok({ action: "status", actionValue: "todo" }), null);
});
