import { toolDefinition } from "@tanstack/ai";
import { z } from "zod";
import { descriptionHtml, LABELS, linkHtml } from "@zadaci/shared/lib/tasks";
import {
	bulkUpdateTasksTool,
	DAY,
	deleteTasksTool,
	ID,
	PRIORITY,
	TAG_LIST,
	TASK_CHANGES,
} from "@zadaci/shared/lib/ai/approval-tools";
import { type AiContext, run } from "./gql.server";

// The assistant's tools that change things. Each runs a GraphQL mutation as the signed-in
// person (so permissions apply) and is logged in the activity feed as "via assistant".
// Deleting, and changing more than 3 tasks at once, wait for the person to approve.

/** Tag names to label ids (built-in or the workspace's own); unknown names come back as an error the model can fix. */
export async function tagIds(
	ctx: AiContext,
	names: string[] | undefined,
): Promise<{ ids: string[] } | { error: string }> {
	if (!names?.length) return { ids: [] };
	const res = await run<{
		workspace: { labels: { id: string; name: string }[] } | null;
	}>(
		ctx,
		`query($slug: String!) { workspace(slug: $slug) { labels { id name } } }`,
	);
	const labels =
		"error" in res ? LABELS : (res.data.workspace?.labels ?? LABELS);
	const ids: string[] = [];
	for (const name of names) {
		const hit = labels.find(
			(l) => l.name.toLowerCase() === name.trim().toLowerCase(),
		);
		if (!hit)
			return {
				error: `Unknown tag "${name}". Tags are: ${labels.map((l) => l.name).join(", ")}`,
			};
		ids.push(hit.id);
	}
	return { ids };
}

async function myMemberId(ctx: AiContext) {
	const res = await run<{
		workspace: { members: { id: string; isMe: boolean }[] } | null;
	}>(
		ctx,
		`query($slug: String!) { workspace(slug: $slug) { members { id isMe } } }`,
	);
	return "error" in res
		? null
		: (res.data.workspace?.members.find((m) => m.isMe)?.id ?? null);
}

async function currentTask(ctx: AiContext, id: string) {
	const res = await run<{
		workspace: {
			task: {
				id: string;
				key: string;
				name: string;
				labels: string[];
				assigneeIds: string[];
			} | null;
		} | null;
	}>(
		ctx,
		`query($slug: String!, $id: ID!) { workspace(slug: $slug) { task(id: $id) { id key name labels assigneeIds } } }`,
		{ id },
	);
	return "error" in res ? null : (res.data.workspace?.task ?? null);
}

const UPDATE = `mutation($slug: String!, $id: ID!, $patch: TaskPatch!) { updateTask(slug: $slug, id: $id, patch: $patch) { id key name } }`;

// without approval, one message may change at most this many tasks (split calls included)
export const FREE_EDITS = 3;

/** Applies one patch (plus tag changes) to each task; returns what changed and what failed. */
export async function patchTasks(
	ctx: AiContext,
	taskIds: string[],
	patch: Record<string, unknown>,
	addTags: string[] = [],
	removeTags: string[] = [],
	approved = false,
) {
	if (!approved) {
		const after = new Set([...ctx.edited, ...taskIds]);
		if (after.size > FREE_EDITS)
			return {
				error: `Changing more than ${FREE_EDITS} tasks in one request needs the user's approval: call bulkUpdateTasks with all the task ids instead.`,
			};
		for (const id of taskIds) ctx.edited.add(id);
	}
	const changed: { id: string; key: string; title: string }[] = [];
	const failed: string[] = [];
	for (const id of taskIds) {
		const task = await currentTask(ctx, id);
		if (!task) {
			failed.push(`${id}: no such task, or you can't see it`);
			continue;
		}
		const labels =
			addTags.length || removeTags.length
				? [
						...new Set([
							...task.labels.filter((l) => !removeTags.includes(l)),
							...addTags,
						]),
					]
				: undefined;
		const res = await run(ctx, UPDATE, {
			id,
			patch: { ...patch, ...(labels && { labels }) },
		});
		if ("error" in res) failed.push(`${task.key}: ${res.error}`);
		else changed.push({ id: task.id, key: task.key, title: task.name });
	}
	return { changed, ...(failed.length && { failed }) };
}

export const createTask = toolDefinition({
	name: "createTask",
	description:
		"Create a task in a project (ids from listProjects), a subtask (parentId), or a copy of a task (copyOf, which ignores the other fields).",
	inputSchema: z.object({
		title: z
			.string()
			.min(1)
			.max(200)
			.optional()
			.describe("needed unless copyOf"),
		projectId: ID.optional().describe("needed unless parentId or copyOf"),
		parentId: ID.optional().describe("make it a subtask of this task"),
		copyOf: ID.optional().describe("copy this task in its own project"),
		dueDate: DAY.optional(),
		priority: PRIORITY.optional(),
		tags: z
			.array(z.string())
			.max(5)
			.optional()
			.describe(`tag names: ${TAG_LIST}`),
		description: z.string().max(2000).optional(),
		link: z
			.url({ protocol: /^https?$/ })
			.max(2000)
			.optional()
			.describe(
				"a web link to add to the description, e.g. the invoice it's about",
			),
		assignToMe: z
			.boolean()
			.optional()
			.describe("assign it to the user (default true)"),
	}),
}).server<AiContext>(async (input, { context }) => {
	if (input.copyOf) {
		const res = await run<{
			duplicateTask: { id: string; key: string; name: string };
		}>(
			context,
			`mutation($slug: String!, $id: ID!) { duplicateTask(slug: $slug, id: $id) { id key name } }`,
			{ id: input.copyOf },
		);
		return "error" in res
			? { error: res.error }
			: { created: res.data.duplicateTask };
	}
	if (!input.title) return { error: "Give the task a title" };
	let projectId = input.projectId;
	if (input.parentId) {
		// a subtask lives in its parent's project
		const parent = await run<{
			workspace: { task: { projectId: string } | null } | null;
		}>(
			context,
			`query($slug: String!, $id: ID!) { workspace(slug: $slug) { task(id: $id) { projectId } } }`,
			{ id: input.parentId },
		);
		if ("error" in parent) return { error: parent.error };
		projectId = parent.data.workspace?.task?.projectId;
		if (!projectId)
			return { error: "No parent task with that id, or you can't see it" };
	}
	if (!projectId) return { error: "Say which project (projectId)" };
	const tags = await tagIds(context, input.tags);
	if ("error" in tags) return { error: tags.error };
	const me = input.assignToMe === false ? null : await myMemberId(context);
	// plain text and the link as the drawer's HTML, so the link can be clicked
	const description =
		(input.description?.trim()
			? descriptionHtml(input.description.trim())
			: "") + (input.link ? linkHtml(input.link) : "");
	const res = await run<{
		createTask: { id: string; key: string; name: string };
	}>(
		context,
		`mutation($slug: String!, $input: TaskInput!) { createTask(slug: $slug, input: $input) { id key name } }`,
		{
			input: {
				projectId,
				...(input.parentId && { parentId: input.parentId }),
				title: input.title,
				...(input.dueDate && { dueDate: input.dueDate }),
				...(input.priority && { priority: input.priority }),
				...(tags.ids.length && { labels: tags.ids }),
				...(description && { description }),
				...(me && { assigneeIds: [me] }),
			},
		},
	);
	if ("error" in res) return { error: res.error };
	return { created: res.data.createTask };
});

export const updateTask = toolDefinition({
	name: "updateTask",
	description:
		"Change 1 to 3 tasks: title, status, priority, due date, tags, assignees, or move them to another project. For more than 3 tasks use bulkUpdateTasks.",
	inputSchema: z.object({
		taskIds: z.array(ID).min(1).max(3),
		title: z
			.string()
			.min(1)
			.max(200)
			.optional()
			.describe("only with a single task"),
		removeTags: z.array(z.string()).max(5).optional(),
		projectId: ID.optional().describe(
			"move them to this project (listProjects)",
		),
		...TASK_CHANGES,
	}),
}).server<AiContext>(async (input, { context }) => {
	if (input.title && input.taskIds.length > 1)
		return { error: "Rename one task at a time" };
	const add = await tagIds(context, input.addTags);
	if ("error" in add) return { error: add.error };
	const remove = await tagIds(context, input.removeTags);
	if ("error" in remove) return { error: remove.error };
	return patchTasks(
		context,
		input.taskIds,
		{
			...(input.title && { title: input.title }),
			...(input.status && { status: input.status }),
			...(input.priority && { priority: input.priority }),
			...(input.dueDate !== undefined && { dueDate: input.dueDate }),
			...(input.assigneeIds && { assigneeIds: input.assigneeIds }),
			...(input.projectId && { projectId: input.projectId }),
		},
		add.ids,
		remove.ids,
	);
});

export const bulkUpdateTasks = bulkUpdateTasksTool.server<AiContext>(
	async (input, { context }) => {
		const add = await tagIds(context, input.addTags);
		if ("error" in add) return { error: add.error };
		return patchTasks(
			context,
			input.taskIds,
			{
				...(input.status && { status: input.status }),
				...(input.priority && { priority: input.priority }),
				...(input.dueDate !== undefined && { dueDate: input.dueDate }),
				...(input.assigneeIds && { assigneeIds: input.assigneeIds }),
			},
			add.ids,
			[],
			true,
		);
	},
);

export const addComment = toolDefinition({
	name: "addComment",
	description:
		"Comment on a task (taskId) or a note page (noteId), written as the user. Give exactly one of the two.",
	inputSchema: z.object({
		taskId: ID.optional(),
		noteId: ID.optional(),
		text: z.string().min(1).max(2000),
	}),
}).server<AiContext>(async ({ taskId, noteId, text }, { context }) => {
	if (!taskId === !noteId) return { error: "Give a taskId or a noteId" };
	const res = taskId
		? await run(
				context,
				`mutation($slug: String!, $t: ID!, $x: String!) { addComment(slug: $slug, taskId: $t, text: $x) { id } }`,
				{ t: taskId, x: text },
			)
		: await run(
				context,
				`mutation($slug: String!, $n: ID!, $x: String!) { addNoteComment(slug: $slug, noteId: $n, text: $x) { id } }`,
				{ n: noteId, x: text },
			);
	return "error" in res ? { error: res.error } : { commented: true };
});

/** Plain text as a page: one paragraph per line, "- " lines as a bulleted list. */
export function textToDoc(text: string) {
	const content: object[] = [];
	let list: object[] | null = null;
	for (const raw of text.split("\n")) {
		const line = raw.trimEnd();
		const para = (t: string) => ({
			type: "paragraph",
			...(t && { content: [{ type: "text", text: t }] }),
		});
		if (/^[-*] /.test(line)) {
			if (!list) {
				list = [];
				content.push({ type: "bulletList", content: list });
			}
			list.push({ type: "listItem", content: [para(line.slice(2))] });
		} else {
			list = null;
			if (line) content.push(para(line));
		}
	}
	return {
		type: "doc",
		content: content.length ? content : [{ type: "paragraph" }],
	};
}

export const createNote = toolDefinition({
	name: "createNote",
	description:
		'Create a note page with a title and plain-text content (use "- " for bullet points).',
	inputSchema: z.object({
		title: z.string().min(1).max(200),
		text: z.string().max(8000).optional(),
	}),
}).server<AiContext>(async ({ title, text }, { context }) => {
	const res = await run<{ createNote: { id: string; title: string } }>(
		context,
		`mutation($slug: String!, $input: NewNote!) { createNote(slug: $slug, input: $input) { id title } }`,
		{ input: { title } },
	);
	if ("error" in res) return { error: res.error };
	const note = res.data.createNote;
	if (text) {
		const saved = await run(
			context,
			`mutation($slug: String!, $id: ID!, $patch: NotePatch!) { updateNote(slug: $slug, id: $id, patch: $patch) { id } }`,
			{ id: note.id, patch: { doc: textToDoc(text) } },
		);
		if ("error" in saved)
			return {
				created: note,
				warning: `The page was made but its text wasn't saved: ${saved.error}`,
			};
	}
	return { created: note };
});

export const deleteTasks = deleteTasksTool.server<AiContext>(
	async ({ taskIds }, { context }) => {
		const res = await run<{ deleteTasks: number }>(
			context,
			`mutation($slug: String!, $ids: [ID!]!) { deleteTasks(slug: $slug, ids: $ids) }`,
			{ ids: taskIds },
		);
		return "error" in res
			? { error: res.error }
			: { deleted: res.data.deleteTasks, canRestore: true };
	},
);

export const WRITE_TOOLS = [
	createTask,
	updateTask,
	bulkUpdateTasks,
	addComment,
	createNote,
	deleteTasks,
];
