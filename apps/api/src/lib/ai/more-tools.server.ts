import { toolDefinition } from "@tanstack/ai";
import { z } from "zod";
import { PROJECT_STATUS } from "@zadaci/db/enums";
import { PROJECT_ICONS } from "@zadaci/shared/lib/projects";
import {
	archiveProjectTool,
	DAY,
	ID,
} from "@zadaci/shared/lib/ai/approval-tools";
import { type AiContext, run } from "./gql.server";
import { textToDoc } from "./write-tools.server";

// The rest of what a person can do in the app, as assistant tools: people, projects, notes,
// bookmarks, timers. Each one is a GraphQL call made as the signed-in person, so the app's own
// permission checks decide what works; the assistant can't do anything they couldn't.

const PROJECT_STATUSES = Object.values(PROJECT_STATUS) as [string, ...string[]];

export const listMembers = toolDefinition({
	name: "listMembers",
	description:
		"List the people in this workspace with their ids, to assign tasks or make someone a project lead.",
	inputSchema: z.object({}),
}).server<AiContext>(async (_input, { context }) => {
	const res = await run<{
		workspace: {
			members: { id: string; name: string; role: string; isMe: boolean }[];
		} | null;
	}>(
		context,
		`query($slug: String!) { workspace(slug: $slug) { members { id name role isMe } } }`,
	);
	if ("error" in res) return { error: res.error };
	return { members: res.data.workspace?.members ?? [] };
});

export const restoreTasks = toolDefinition({
	name: "restoreTasks",
	description: "Bring back tasks that were deleted (undo a delete).",
	inputSchema: z.object({ taskIds: z.array(ID).min(1).max(50) }),
}).server<AiContext>(async ({ taskIds }, { context }) => {
	const res = await run<{ restoreTasks: number }>(
		context,
		`mutation($slug: String!, $ids: [ID!]!) { restoreTasks(slug: $slug, ids: $ids) }`,
		{ ids: taskIds },
	);
	return "error" in res
		? { error: res.error }
		: { restored: res.data.restoreTasks };
});

export const startTimer = toolDefinition({
	name: "startTimer",
	description:
		"Start the time tracker on a task (stops one already running). The time is added to the task when stopped.",
	inputSchema: z.object({ taskId: ID }),
}).server<AiContext>(async ({ taskId }, { context }) => {
	const res = await run(
		context,
		`mutation($slug: String!, $t: ID!) { startTimer(slug: $slug, taskId: $t) }`,
		{ t: taskId },
	);
	return "error" in res ? { error: res.error } : { started: true };
});

export const stopTimer = toolDefinition({
	name: "stopTimer",
	description: "Stop your running time tracker; its time is added to the task.",
	inputSchema: z.object({}),
}).server<AiContext>(async (_input, { context }) => {
	const res = await run(
		context,
		`mutation($slug: String!) { stopTimer(slug: $slug) }`,
	);
	return "error" in res ? { error: res.error } : { stopped: true };
});

type ProjectRow = { id: string; title: string };

export const createProject = toolDefinition({
	name: "createProject",
	description: "Create a new project.",
	inputSchema: z.object({
		title: z.string().min(1).max(120),
		description: z.string().max(2000).optional(),
		dueDate: DAY.optional(),
		leadId: ID.optional().describe("a member id from listMembers"),
	}),
}).server<AiContext>(async (input, { context }) => {
	const res = await run<{ createProject: ProjectRow }>(
		context,
		`mutation($slug: String!, $input: ProjectInput!) { createProject(slug: $slug, input: $input) { id title } }`,
		{
			input: {
				title: input.title,
				icon: PROJECT_ICONS[0][0],
				color: "indigo",
				...(input.description && { description: input.description }),
				...(input.dueDate && { dueDate: input.dueDate }),
				...(input.leadId && { leadId: input.leadId }),
			},
		},
	);
	return "error" in res
		? { error: res.error }
		: { projects: [res.data.createProject] };
});

export const updateProject = toolDefinition({
	name: "updateProject",
	description:
		"Change a project: title, description, status, start or due date, or lead.",
	inputSchema: z.object({
		projectId: ID,
		title: z.string().min(1).max(120).optional(),
		description: z.string().max(2000).optional(),
		status: z.enum(PROJECT_STATUSES).optional(),
		startDate: DAY.nullable().optional(),
		dueDate: DAY.nullable().optional(),
		leadId: ID.nullable().optional(),
	}),
}).server<AiContext>(async ({ projectId, ...patch }, { context }) => {
	const res = await run<{ updateProject: ProjectRow }>(
		context,
		`mutation($slug: String!, $p: ID!, $input: ProjectPatch!) { updateProject(slug: $slug, projectId: $p, input: $input) { id title } }`,
		{ p: projectId, input: patch },
	);
	return "error" in res
		? { error: res.error }
		: { projects: [res.data.updateProject] };
});

export const archiveProject = archiveProjectTool.server<AiContext>(
	async ({ projectId }, { context }) => {
		const res = await run<{ archiveProject: ProjectRow }>(
			context,
			`mutation($slug: String!, $p: ID!) { archiveProject(slug: $slug, projectId: $p, archived: true) { id title } }`,
			{ p: projectId },
		);
		return "error" in res
			? { error: res.error }
			: { archived: res.data.archiveProject.title, canRestore: true };
	},
);

export const addMilestone = toolDefinition({
	name: "addMilestone",
	description: "Add a milestone (a named date) to a project.",
	inputSchema: z.object({
		projectId: ID,
		name: z.string().min(1).max(120),
		date: DAY,
	}),
}).server<AiContext>(async ({ projectId, name, date }, { context }) => {
	const res = await run(
		context,
		`mutation($slug: String!, $p: ID!, $n: String!, $d: String!) { addMilestone(slug: $slug, projectId: $p, name: $n, date: $d) { id } }`,
		{ p: projectId, n: name, d: date },
	);
	return "error" in res ? { error: res.error } : { added: name };
});

export const editNote = toolDefinition({
	name: "editNote",
	description:
		'Rename a note page and/or add text to the end of it (plain text, "- " lines become bullets).',
	inputSchema: z.object({
		noteId: ID,
		title: z.string().min(1).max(200).optional(),
		appendText: z.string().min(1).max(8000).optional(),
	}),
}).server<AiContext>(async ({ noteId, title, appendText }, { context }) => {
	if (!title && !appendText) return { error: "Nothing to change" };
	let doc: unknown;
	if (appendText) {
		const cur = await run<{
			note: { doc: { content?: unknown[] } | null } | null;
		}>(
			context,
			`query($slug: String!, $id: ID!) { note(slug: $slug, id: $id) { doc } }`,
			{ id: noteId },
		);
		if ("error" in cur) return { error: cur.error };
		if (!cur.data.note)
			return { error: "No note with that id, or you can't see it" };
		doc = {
			type: "doc",
			content: [
				...(cur.data.note.doc?.content ?? []),
				...textToDoc(appendText).content,
			],
		};
	}
	const res = await run<{ updateNote: { id: string; title: string } }>(
		context,
		`mutation($slug: String!, $id: ID!, $patch: NotePatch!) { updateNote(slug: $slug, id: $id, patch: $patch) { id title } }`,
		{
			id: noteId,
			patch: { ...(title && { title }), ...(doc ? { doc } : {}) },
		},
	);
	return "error" in res
		? { error: res.error }
		: { notes: [res.data.updateNote] };
});

export const saveBookmark = toolDefinition({
	name: "saveBookmark",
	description: "Save a link as a bookmark.",
	inputSchema: z.object({
		url: z.string().url().max(2000),
		title: z.string().max(200).optional(),
		tags: z.array(z.string().max(40)).max(8).optional(),
	}),
}).server<AiContext>(async ({ url, title, tags }, { context }) => {
	const res = await run<{ createBookmark: { id: string; title: string } }>(
		context,
		`mutation($slug: String!, $input: NewBookmark!) { createBookmark(slug: $slug, input: $input) { id title } }`,
		{ input: { url, ...(title && { title }), ...(tags && { tags }) } },
	);
	return "error" in res
		? { error: res.error }
		: { saved: res.data.createBookmark };
});

export const MORE_TOOLS = [
	listMembers,
	restoreTasks,
	startTimer,
	stopTimer,
	createProject,
	updateProject,
	archiveProject,
	addMilestone,
	editNote,
	saveBookmark,
];
