import { TASK_STATUSES } from "../tasks";

// How Zad's work reads in a chat, for the website and the app alike: which steps only look
// things up, what each step says, the tasks, projects and notes a step found or changed, and
// @mentions in messages.

/** Zad's tools that only look things up; every other tool changes something. */
export const READ_ONLY = new Set([
	"searchItems",
	"listTasks",
	"listProjects",
	"getItem",
	"listMembers",
]);

export const SUGGESTIONS = [
	"Plan my week",
	"What's due this week?",
	"What's overdue?",
	"How are my projects doing?",
	"Add a task to send the invoice on Friday",
];

export type Item = {
	kind: "task" | "project" | "note";
	id: string;
	label: string;
	/** a task's status id, for its icon */
	status?: string;
	/** a task's project, or a project's colour */
	sub?: string;
};

export type ToolCall = { name: string; input?: unknown; output?: unknown };

const parse = (v: unknown) => {
	if (typeof v !== "string") return v;
	try {
		return JSON.parse(v);
	} catch {
		return null;
	}
};

const statusId = (name: unknown) =>
	TASK_STATUSES.find((s) => s.name === name || s.id === name)?.id ?? "todo";

type Row = Record<string, unknown>;
const task = (t: Row): Item => ({
	kind: "task",
	id: String(t.id),
	label: [t.key, t.title ?? t.name].filter(Boolean).join(" "),
	status: statusId(t.status),
	sub: typeof t.project === "string" ? t.project : undefined,
});

/** The items a tool call found or changed, from its result. */
export function itemsOf(call: ToolCall): Item[] {
	const out = parse(call.output) as Row | null;
	const input = parse(call.input) as Row | null;
	if (!out || typeof out !== "object" || "error" in out) return [];
	const rows = (v: unknown) => (Array.isArray(v) ? (v as Row[]) : []);
	const items: Item[] = [
		...rows(out.tasks).map(task),
		...rows(out.changed)
			.filter((c) => c.id)
			.map(task),
		...rows(out.projects).map((p) => ({
			kind: "project" as const,
			id: String(p.id),
			label: String(p.title),
		})),
		...rows(out.notes).map((n) => ({
			kind: "note" as const,
			id: String(n.id),
			label: String(n.title || "Untitled"),
		})),
	];
	const created = out.created as Row | undefined;
	if (created?.id)
		items.push(
			call.name === "createNote"
				? { kind: "note", id: String(created.id), label: String(created.title) }
				: task(created),
		);
	if (call.name === "getItem" && out.id && input?.kind !== "bookmark")
		items.push(
			input?.kind === "note"
				? { kind: "note", id: String(out.id), label: String(out.title) }
				: task(out),
		);
	return items;
}

/** Each item once, in the order first seen. */
export function uniqueItems(items: Item[]) {
	const seen = new Set<string>();
	return items.filter((i) => {
		const k = `${i.kind}-${i.id}`;
		if (seen.has(k)) return false;
		seen.add(k);
		return true;
	});
}

/** What a step reads as, while it runs and once it's done. */
const STEP: Record<string, [string, string]> = {
	searchItems: ["Searching the workspace", "Searched the workspace"],
	listTasks: ["Looking at tasks", "Looked at tasks"],
	listProjects: ["Looking at projects", "Looked at projects"],
	getItem: ["Opening an item", "Opened an item"],
	createTask: ["Creating a task", "Created a task"],
	updateTask: ["Updating tasks", "Updated tasks"],
	addTag: ["Adding a tag", "Added a tag"],
	bulkUpdateTasks: ["Updating tasks", "Updated tasks"],
	moveTask: ["Moving a task", "Moved a task"],
	addComment: ["Adding a comment", "Added a comment"],
	createNote: ["Writing a note", "Wrote a note"],
	deleteTasks: ["Deleting tasks", "Deleted tasks"],
	listMembers: ["Looking at people", "Looked at people"],
	assignTasks: ["Assigning tasks", "Assigned tasks"],
	addSubtask: ["Adding a subtask", "Added a subtask"],
	restoreTasks: ["Restoring tasks", "Restored tasks"],
	duplicateTask: ["Copying a task", "Copied a task"],
	timer: ["Updating the timer", "Updated the timer"],
	createProject: ["Creating a project", "Created a project"],
	updateProject: ["Updating a project", "Updated a project"],
	archiveProject: ["Archiving a project", "Archived a project"],
	addMilestone: ["Adding a milestone", "Added a milestone"],
	editNote: ["Editing a note", "Edited a note"],
	commentOnNote: ["Commenting on a note", "Commented on a note"],
	saveBookmark: ["Saving a bookmark", "Saved a bookmark"],
};

export function stepLabel(call: ToolCall, done: boolean) {
	const [doing, did] = STEP[call.name] ?? [call.name, call.name];
	const q = (parse(call.input) as Row | null)?.query;
	return call.name === "searchItems" && typeof q === "string"
		? `${done ? "Searched" : "Searching"} for “${q}”`
		: done
			? did
			: doing;
}

// @[ALP-1 Wireframes](task:abc123): how a mention is written into a message
export const MENTION =
	/@\[([^\]]{1,120})\]\((task|project|note):([A-Za-z0-9_-]{1,32})\)/g;

export const mentionToken = (item: Item) =>
	`@[${item.label.replace(/[[\]]/g, "")}](${item.kind}:${item.id})`;

/** A typed message with its picked @names swapped for mention tokens (longest names first). */
export const withMentions = (text: string, picked: Item[]) =>
	[...picked]
		.filter((i) => text.includes(`@${i.label}`))
		.sort((a, b) => b.label.length - a.label.length)
		.reduce(
			(t, item) => t.split(`@${item.label}`).join(mentionToken(item)),
			text.trim(),
		);

/** A message's text in pieces: plain text and the @mentions in it. */
export function splitMentions(
	text: string,
): ({ text: string } | { item: Item })[] {
	const out: ({ text: string } | { item: Item })[] = [];
	let last = 0;
	for (const m of text.matchAll(MENTION)) {
		if ((m.index ?? 0) > last) out.push({ text: text.slice(last, m.index) });
		out.push({ item: { kind: m[2], id: m[3], label: m[1] } as Item });
		last = (m.index ?? 0) + m[0].length;
	}
	if (last < text.length) out.push({ text: text.slice(last) });
	return out;
}

type Message = { role: string; parts: readonly unknown[]; metadata?: unknown };

/** The agent's tool rounds come back as several assistant messages: one turn shows them as one. */
export function mergeTurns<M extends Message>(messages: readonly M[]): M[] {
	const turns: M[] = [];
	for (const m of messages) {
		const prev = turns.at(-1);
		if (m.role === "assistant" && prev?.role === "assistant")
			turns[turns.length - 1] = {
				...prev,
				parts: [...prev.parts, ...m.parts],
				metadata: m.metadata ?? prev.metadata,
			};
		else turns.push(m);
	}
	return turns;
}

/** How many changes Zad has finished (write steps with a result), to refresh what's on screen. */
export const countChanges = (messages: readonly Message[]) =>
	messages.reduce(
		(n, m) =>
			n +
			(m.parts as { type: string; name?: unknown; output?: unknown }[]).filter(
				(p) =>
					p.type === "tool-call" &&
					p.output !== undefined &&
					!READ_ONLY.has(String(p.name)),
			).length,
		0,
	);
