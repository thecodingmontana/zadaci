// A project's automations (ZAD-158): "when this happens to a task, do that". Shared so the API
// checks rules the same way the website and app describe them.

import { PRIORITIES, TASK_STATUSES } from "./tasks";

export type Trigger = "status" | "label";
export type Action = "notify" | "assign" | "label" | "priority" | "status";

export type Automation = {
	id: string;
	/** a task moves to the status `triggerValue`, or gets that label */
	trigger: Trigger;
	triggerValue: string;
	/** notify `lead`, `assignees` or a member; assign a member; add a label; set priority or status */
	action: Action;
	actionValue: string;
};

/** Enough for any project; more is a sign of a loop someone is fighting. */
export const MAX_AUTOMATIONS = 20;

export const TRIGGERS: [Trigger, string][] = [
	["status", "Moves to"],
	["label", "Gets the label"],
];

export const ACTIONS: [Action, string][] = [
	["notify", "Notify"],
	["assign", "Assign to"],
	["label", "Add the label"],
	["priority", "Set priority to"],
	["status", "Move to"],
];

/** Who "Notify" can reach besides one person. */
export const NOTIFY_GROUPS: [string, string][] = [
	["lead", "The project lead"],
	["assignees", "The assignees"],
];

const STATUS_IDS = TASK_STATUSES.map((s) => s.id) as string[];
const PRIORITY_IDS = PRIORITIES.map((p) => p.id) as string[];

/**
 * Why a rule can't be saved, or null. Labels and members are checked against what exists by
 * the caller (`labels`, `members`).
 */
export function automationProblem(
	a: Automation,
	labels: string[],
	members: string[],
): string | null {
	if (a.trigger === "status") {
		if (!STATUS_IDS.includes(a.triggerValue)) return "Pick a status";
	} else if (a.trigger === "label") {
		if (!labels.includes(a.triggerValue)) return "Pick a label";
	} else return "Pick when it runs";
	switch (a.action) {
		case "notify":
			return NOTIFY_GROUPS.some(([k]) => k === a.actionValue) ||
				members.includes(a.actionValue)
				? null
				: "Pick who to notify";
		case "assign":
			return members.includes(a.actionValue) ? null : "Pick someone to assign";
		case "label":
			return labels.includes(a.actionValue) ? null : "Pick a label";
		case "priority":
			return PRIORITY_IDS.includes(a.actionValue) ? null : "Pick a priority";
		case "status":
			if (!STATUS_IDS.includes(a.actionValue)) return "Pick a status";
			// "when it moves to Done, move it to Done" would do nothing
			return a.trigger === "status" && a.triggerValue === a.actionValue
				? "It's already there"
				: null;
		default:
			return "Pick what it does";
	}
}

/** The rules a change to a task sets off: a new status, and each label it newly has. */
export function firedBy(
	rules: Automation[],
	before: { status: string; labels: string[] },
	after: { status: string; labels: string[] },
) {
	const added = after.labels.filter((l) => !before.labels.includes(l));
	return rules.filter((r) =>
		r.trigger === "status"
			? before.status !== after.status && r.triggerValue === after.status
			: added.includes(r.triggerValue),
	);
}
