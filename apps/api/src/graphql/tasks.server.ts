import { createError } from "evlog";
import {
	and,
	asc,
	count,
	desc,
	eq,
	inArray,
	isNotNull,
	isNull,
	max,
	ne,
	notInArray,
	or,
	type SQL,
	sql,
} from "drizzle-orm";
import { celebrateQuest } from "./quest.server";
import { z } from "zod";
import { db, tables } from "@zadaci/db";
import { PRIORITY, STATUS } from "@zadaci/db/enums";
import { queueGitHubSync } from "../lib/github-sync.server";
import type { ProjectRight } from "@zadaci/shared/lib/permissions";
import { fromDay, toDay } from "@zadaci/shared/lib/projects";
import { type Automation, firedBy } from "@zadaci/shared/lib/automations";
import {
	ESTIMATES,
	LABELS,
	PRIORITIES,
	priority as priorityOf,
	nextDue,
	RECURS,
	TASK_STATUSES,
	taskKey,
	taskStatus,
} from "@zadaci/shared/lib/tasks";
import { fmtDay } from "@zadaci/shared/lib/time";
import { logActivity, notify } from "./activity.server";
import { checkLabels } from "./labels.server";
import { projectAudience, requireProject } from "./projects.server";
import {
	badInput,
	type findWorkspaces,
	type GraphQLContext,
	projectScope,
	requireUser,
} from "./schema.server";
import { DAY, requireWorkspace } from "./settings.server";
import { findTemplate } from "./task-templates.server";

// Tasks (reference actions.js createTask / updateTask / applyPatch): the rows every task view
// reads, and every change those views make. Reading needs view rights on the project,
// changing needs edit rights (see src/lib/permissions.ts projectRight).

type TaskRow = typeof tables.task.$inferSelect;
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Workspace = Awaited<ReturnType<typeof findWorkspaces>>[number];

export const tasksTypeDefs = /* GraphQL */ `
	extend type Task {
		"short code, e.g. WEB-12"
		key: String!
		number: Int!
		projectId: ID!
		parentId: ID
		description: String
		"the first assignee, for views that show one person"
		assigneeId: ID
		"everyone the task is assigned to"
		assigneeIds: [ID!]!
		"YYYY-MM-DD"
		startDate: String
		labels: [String!]!
		estimate: String
		recur: String
		sortOrder: Float!
		completedAt: String
		archivedAt: String
		createdAt: String!
		updatedAt: String!
		isFavorite: Boolean!
		subtaskCount: Int!
		subtaskDone: Int!
		commentCount: Int!
		attachmentCount: Int!
		"tasks this one is blocked by"
		dependsOn: [ID!]!
		subtasks: [Task!]!
	}

	input TaskInput {
		projectId: ID!
		title: String!
		parentId: ID
		status: String
		priority: String
		assigneeId: ID
		"the whole list; wins over assigneeId"
		assigneeIds: [ID!]
		dueDate: String
		startDate: String
		labels: [String!]
		description: String
		estimate: String
		recur: String
		"a task template: fills in what's left blank and adds its subtasks"
		templateId: ID
	}

	input TaskPatch {
		title: String
		description: String
		status: String
		priority: String
		assigneeId: ID
		"the whole list; wins over assigneeId"
		assigneeIds: [ID!]
		dueDate: String
		startDate: String
		labels: [String!]
		estimate: String
		recur: String
		projectId: ID
		sortOrder: Float
	}

	extend type Workspace {
		"top-level tasks in projects the viewer can see"
		tasks(projectId: ID, assigneeId: ID, includeArchived: Boolean): [Task!]!
		task(id: ID!): Task
		"sidebar badges: the viewer's open tasks, and archived tasks plus projects"
		myOpenTasks: Int!
		archivedCount: Int!
	}

	extend type Mutation {
		createTask(slug: String!, input: TaskInput!): Task!
		updateTask(slug: String!, id: ID!, patch: TaskPatch!): Task!
		bulkUpdateTasks(slug: String!, ids: [ID!]!, patch: TaskPatch!): Int!
		deleteTasks(slug: String!, ids: [ID!]!): Int!
		"brings deleted tasks back (and the subtasks deleted with them), for Undo"
		restoreTasks(slug: String!, ids: [ID!]!): Int!
		archiveTask(slug: String!, id: ID!, archived: Boolean!): Task!
		duplicateTask(slug: String!, id: ID!): Task!
		setDependencies(slug: String!, id: ID!, dependsOn: [ID!]!): Task!
		toggleTaskFavorite(slug: String!, id: ID!): Boolean!
	}
`;

const STATUS_IDS: [string, ...string[]] = [
	"abandoned",
	...TASK_STATUSES.map((s) => s.id),
];
const PRIORITY_IDS = PRIORITIES.map((p) => p.id) as [string, ...string[]];
const fields = {
	title: z.string().trim().min(1, "Give the task a name").max(500),
	description: z.string().max(50_000).nullish(),
	status: z.enum(STATUS_IDS).nullish(),
	priority: z.enum(PRIORITY_IDS).nullish(),
	assigneeId: z.string().nullish(),
	assigneeIds: z.array(z.string()).max(20, "Up to 20 people").nullish(),
	dueDate: DAY.nullish(),
	startDate: DAY.nullish(),
	// built-in or the workspace's own (checkLabels)
	labels: z.array(z.string().max(16)).max(8).nullish(),
	estimate: z.enum(ESTIMATES as [string, ...string[]]).nullish(),
	recur: z.enum(RECURS as [string, ...string[]]).nullish(),
};
const taskInput = z.object({
	...fields,
	projectId: z.string(),
	parentId: z.string().nullish(),
	templateId: z.string().nullish(),
});
const taskPatch = z
	.object({ ...fields, projectId: z.string(), sortOrder: z.number().finite() })
	.partial();
type Patch = z.infer<typeof taskPatch>;

function parse<T>(schema: z.ZodType<T>, value: unknown): T {
	const result = schema.safeParse(value);
	if (!result.success)
		badInput(result.error.issues[0]?.message ?? "Invalid input");
	return result.data;
}

// ---- reading -------------------------------------------------------------

type Enriched = TaskRow & {
	projectKey: string;
	assigneeId: string | null;
	assigneeIds: string[];
	isFavorite: boolean;
	subtaskCount: number;
	subtaskDone: number;
	commentCount: number;
	attachmentCount: number;
	dependsOn: string[];
};

/** Task rows plus everything the views show, fetched in a handful of grouped queries. */
export async function enrichTasks(
	where: SQL | undefined,
	viewerUserId: string,
	order: "sort" | "created" = "sort",
): Promise<Enriched[]> {
	const rows = await db
		.select({ task: tables.task, projectKey: tables.project.key })
		.from(tables.task)
		.innerJoin(tables.project, eq(tables.project.id, tables.task.project_id))
		.where(
			and(
				isNull(tables.task.deleted_at),
				isNull(tables.project.deleted_at),
				where,
			),
		)
		.orderBy(
			order === "sort"
				? asc(tables.task.sort_order)
				: asc(tables.task.created_at),
			asc(tables.task.number),
		);
	if (!rows.length) return [];
	const ids = rows.map((r) => r.task.id);
	const [assignees, subtasks, comments, files, deps, favorites] =
		await Promise.all([
			db
				.select({
					taskId: tables.task_assignees.task_id,
					memberId: tables.task_assignees.member_id,
				})
				.from(tables.task_assignees)
				.where(
					and(
						inArray(tables.task_assignees.task_id, ids),
						isNull(tables.task_assignees.deleted_at),
					),
				)
				.orderBy(desc(tables.task_assignees.assigned_at)),
			db
				.select({
					parentId: tables.task.parent_task_id,
					n: count(),
					done: sql<number>`count(*) filter (where ${tables.task.status} = 'completed')`.mapWith(
						Number,
					),
				})
				.from(tables.task)
				.where(
					and(
						inArray(tables.task.parent_task_id, ids),
						isNull(tables.task.deleted_at),
					),
				)
				.groupBy(tables.task.parent_task_id),
			db
				.select({ taskId: tables.comment.entity_id, n: count() })
				.from(tables.comment)
				.where(
					and(
						eq(tables.comment.entity_type, "task"),
						inArray(tables.comment.entity_id, ids),
						isNull(tables.comment.deleted_at),
					),
				)
				.groupBy(tables.comment.entity_id),
			db
				.select({ taskId: tables.task_attachment.task_id, n: count() })
				.from(tables.task_attachment)
				.where(
					and(
						inArray(tables.task_attachment.task_id, ids),
						isNull(tables.task_attachment.deleted_at),
					),
				)
				.groupBy(tables.task_attachment.task_id),
			db
				.select({
					taskId: tables.task_dependency.task_id,
					dependsOn: tables.task_dependency.depends_on_id,
				})
				.from(tables.task_dependency)
				// a deleted task isn't waited on (the row stays, so restoring it brings it back);
				// listing it made every later dependency edit fail
				.innerJoin(
					tables.task,
					and(
						eq(tables.task.id, tables.task_dependency.depends_on_id),
						isNull(tables.task.deleted_at),
					),
				)
				.where(inArray(tables.task_dependency.task_id, ids)),
			db
				.select({ taskId: tables.favorite.entity_id })
				.from(tables.favorite)
				.where(
					and(
						eq(tables.favorite.user_id, viewerUserId),
						eq(tables.favorite.entity_type, "task"),
						inArray(tables.favorite.entity_id, ids),
					),
				),
		]);
	const by = <T extends { taskId: string }>(list: T[]) => {
		const map = new Map<string, T[]>();
		for (const item of list) {
			const group = map.get(item.taskId);
			if (group) group.push(item);
			else map.set(item.taskId, [item]);
		}
		return map;
	};
	const assigneeMap = by(assignees);
	const commentMap = by(comments);
	const fileMap = by(files.map((f) => ({ ...f, taskId: f.taskId ?? "" })));
	const depMap = by(deps);
	const favs = new Set(favorites.map((f) => f.taskId));
	const subMap = new Map(subtasks.map((s) => [s.parentId, s]));
	return rows.map(({ task, projectKey }) => {
		const sub = subMap.get(task.id);
		return {
			...task,
			projectKey,
			assigneeId: assigneeMap.get(task.id)?.[0]?.memberId ?? null,
			// oldest first, so the list keeps its order as people are added
			assigneeIds: (assigneeMap.get(task.id) ?? [])
				.map((a) => a.memberId)
				.reverse(),
			isFavorite: favs.has(task.id),
			subtaskCount: sub?.n ?? 0,
			subtaskDone: sub?.done ?? 0,
			commentCount: commentMap.get(task.id)?.[0]?.n ?? 0,
			attachmentCount: fileMap.get(task.id)?.[0]?.n ?? 0,
			dependsOn: (depMap.get(task.id) ?? []).map((d) => d.dependsOn),
		};
	});
}

async function enrichOne(taskId: string, viewerUserId: string) {
	const [task] = await enrichTasks(eq(tables.task.id, taskId), viewerUserId);
	if (!task) throw createError("Task disappeared");
	return task;
}

/** A task the viewer can see in this workspace, with their right on its project. */
export async function requireTask(
	ctx: GraphQLContext,
	slug: string,
	taskId: string,
	right: ProjectRight = "view",
) {
	const user = requireUser(ctx);
	const [row] = await db
		.select({ projectId: tables.task.project_id })
		.from(tables.task)
		.where(and(eq(tables.task.id, taskId), isNull(tables.task.deleted_at)));
	if (!row) badInput("Task not found");
	const found = await requireProject(ctx, slug, row.projectId, { right });
	const [task] = await db
		.select()
		.from(tables.task)
		.where(eq(tables.task.id, taskId));
	if (!task) badInput("Task not found");
	return { ...found, user, task };
}

/** Several tasks the viewer may change, checking each project once (bulk actions). */
async function requireTasks(
	ctx: GraphQLContext,
	slug: string,
	ids: string[],
	right: ProjectRight,
) {
	const user = requireUser(ctx);
	const tasks = await db
		.select()
		.from(tables.task)
		.where(and(inArray(tables.task.id, ids), isNull(tables.task.deleted_at)));
	if (tasks.length !== ids.length) badInput("Task not found");
	const checked = new Map<string, Awaited<ReturnType<typeof requireProject>>>();
	for (const t of tasks)
		if (!checked.has(t.project_id))
			checked.set(
				t.project_id,
				await requireProject(ctx, slug, t.project_id, { right }),
			);
	return { user, tasks, checked };
}

// ---- changing --------------------------------------------------------------

const memberName = async (memberId: string) => {
	const [m] = await db
		.select({ name: tables.user.name, userId: tables.user.id })
		.from(tables.workspace_members)
		.innerJoin(
			tables.user,
			eq(tables.user.id, tables.workspace_members.user_id),
		)
		.where(eq(tables.workspace_members.id, memberId));
	return m;
};

/** Next key number in a project, taken atomically. */
async function nextNumber(q: Tx | typeof db, projectId: string) {
	const [row] = await q
		.update(tables.project)
		.set({ task_seq: sql`${tables.project.task_seq} + 1` })
		.where(eq(tables.project.id, projectId))
		.returning({ n: tables.project.task_seq });
	return row?.n ?? 1;
}

/** The people a patch or new task assigns: the list if given, else the single assignee. */
const assigneesOf = (input: {
	assigneeId?: string | null;
	assigneeIds?: string[] | null;
}) => [
	...new Set(input.assigneeIds ?? (input.assigneeId ? [input.assigneeId] : [])),
];

/** Makes the task's assignees exactly these people, keeping rows for those who stay. */
async function setAssignees(
	q: Tx | typeof db,
	taskId: string,
	memberIds: string[],
) {
	const current = await q
		.select({ memberId: tables.task_assignees.member_id })
		.from(tables.task_assignees)
		.where(
			and(
				eq(tables.task_assignees.task_id, taskId),
				isNull(tables.task_assignees.deleted_at),
			),
		);
	const had = current.map((c) => c.memberId);
	const removed = had.filter((m) => !memberIds.includes(m));
	const added = memberIds.filter((m) => !had.includes(m));
	if (removed.length)
		await q
			.update(tables.task_assignees)
			.set({ deleted_at: new Date() })
			.where(
				and(
					eq(tables.task_assignees.task_id, taskId),
					inArray(tables.task_assignees.member_id, removed),
					isNull(tables.task_assignees.deleted_at),
				),
			);
	if (added.length)
		await q.insert(tables.task_assignees).values(
			added.map((member_id) => ({
				task_id: taskId,
				member_id,
				assigned_at: new Date(),
			})),
		);
	return { added, removed };
}

async function checkAssignee(
	workspaceId: string,
	projectId: string,
	memberId: string | null | undefined,
) {
	if (!memberId) return;
	const [m] = await db
		.select({
			id: tables.workspace_members.id,
			role: tables.workspace_members.role,
		})
		.from(tables.workspace_members)
		.where(
			and(
				eq(tables.workspace_members.id, memberId),
				eq(tables.workspace_members.workspace_id, workspaceId),
				isNull(tables.workspace_members.deleted_at),
			),
		);
	if (!m) badInput("The assignee must be someone in this workspace");
	// assigning sends them the task and project names, so they must be able to see it
	const sees = await projectAudience(projectId);
	if (!sees({ memberId: m.id, role: m.role }))
		badInput("The assignee must be someone who can see this project");
}

type Actor = { workspace: Workspace; userId: string };

const DESCRIBED = "edited the description of";

const taskActivity = (
	actor: Actor,
	task: TaskRow,
	verb: string,
	extra?: string,
	q: Tx | typeof db = db,
) => {
	// its GitHub issue (projects linked through the app) follows, once this is saved
	queueGitHubSync(task.parent_task_id ?? task.id);
	return logActivity(q, {
		workspace_id: actor.workspace.id,
		actor_id: actor.userId,
		kind: "task",
		verb,
		target: task.name,
		extra,
		project_id: task.project_id,
		task_id: task.parent_task_id ?? task.id,
	});
};

async function notifyAssignee(actor: Actor, task: TaskRow, memberId: string) {
	const person = await memberName(memberId);
	if (!person || person.userId === actor.userId) return;
	await notify(db, [
		{
			user_id: person.userId,
			workspace_id: actor.workspace.id,
			actor_id: actor.userId,
			type: "assign",
			text: "assigned you",
			task_id: task.id,
			project_id: task.project_id,
		},
	]);
}

/**
 * Applies one edit to a task and records it, the way the reference applyPatch does:
 * completion dates, the "moved/completed/reopened" feed lines, and the next copy of a
 * repeating task when it gets done.
 */
/** Refuse assignees who can't see the project before anything is written, so a bad one can't
 * leave half the edit saved. */
async function checkAssignees(actor: Actor, projectId: string, patch: Patch) {
	if (patch.assigneeId === undefined && patch.assigneeIds === undefined) return;
	for (const m of assigneesOf(patch))
		await checkAssignee(actor.workspace.id, projectId, m);
}

/**
 * Drops halve the gap between two tasks, so ~50 into the same spot would run out of decimals and
 * tie. Once a task sits within a hair of a sibling, its list is renumbered 1, 2, 3… in order.
 */
async function spaceOut(task: TaskRow): Promise<TaskRow> {
	const siblings = and(
		eq(tables.task.project_id, task.project_id),
		task.parent_task_id
			? eq(tables.task.parent_task_id, task.parent_task_id)
			: isNull(tables.task.parent_task_id),
	);
	const [close] = await db
		.select({ id: tables.task.id })
		.from(tables.task)
		.where(
			and(
				siblings,
				ne(tables.task.id, task.id),
				sql`abs(${tables.task.sort_order} - ${task.sort_order}) < 1e-6`,
			),
		)
		.limit(1);
	if (!close) return task;
	await db.execute(sql`
		update ${tables.task} set sort_order = r.n
		from (
			select id, row_number() over (order by sort_order, created_at) as n
			from ${tables.task} where ${siblings}
		) r
		where ${tables.task}.id = r.id`);
	const [now] = await db
		.select()
		.from(tables.task)
		.where(eq(tables.task.id, task.id));
	return now ?? task;
}

async function applyPatch(actor: Actor, task: TaskRow, patch: Patch) {
	await checkAssignees(actor, task.project_id, patch);
	const set: Partial<typeof tables.task.$inferInsert> = {};
	const logs: [string, string?][] = [];
	if (patch.title !== undefined && patch.title !== task.name) {
		set.name = patch.title;
		logs.push(["renamed", `to “${patch.title}”`]);
	}
	if (
		patch.description !== undefined &&
		(patch.description || null) !== task.description
	) {
		set.description = patch.description || null;
		// the editor saves as you type: one feed line per person per task every 10 minutes
		const [recent] = await db
			.select({ id: tables.activity.id })
			.from(tables.activity)
			.where(
				and(
					eq(tables.activity.task_id, task.parent_task_id ?? task.id),
					eq(tables.activity.actor_id, actor.userId),
					eq(tables.activity.verb, DESCRIBED),
					sql`${tables.activity.created_at} > now() - interval '10 minutes'`,
				),
			)
			.limit(1);
		if (!recent) logs.push([DESCRIBED]);
	}
	// status logs wait until the write confirms this request made the change
	const statusLogs: [string, string?][] = [];
	const statusAt = logs.length;
	if (patch.status && patch.status !== task.status) {
		set.status = patch.status as STATUS;
		const done = patch.status === STATUS.COMPLETED;
		set.completed_at = done ? new Date() : null;
		if (task.parent_task_id)
			statusLogs.push([
				done ? "completed subtask on" : "reopened subtask on",
				`“${task.name}”`,
			]);
		else if (done) statusLogs.push(["completed"]);
		else if (task.status === STATUS.COMPLETED) statusLogs.push(["reopened"]);
		else
			statusLogs.push([
				"moved",
				`from ${taskStatus(task.status).name} to ${taskStatus(patch.status).name}`,
			]);
	}
	if (patch.priority && patch.priority !== task.priority) {
		set.priority = patch.priority as PRIORITY;
		logs.push(["changed priority of", `to ${priorityOf(patch.priority).name}`]);
	}
	if (patch.dueDate !== undefined && patch.dueDate !== toDay(task.due_date)) {
		set.due_date = patch.dueDate ? fromDay(patch.dueDate) : null;
		logs.push([
			"changed due date of",
			patch.dueDate ? `to ${fmtDay(patch.dueDate)}` : "(cleared)",
		]);
	}
	if (
		patch.startDate !== undefined &&
		patch.startDate !== toDay(task.start_date)
	) {
		set.start_date = patch.startDate ? fromDay(patch.startDate) : null;
		logs.push([
			"changed start date of",
			patch.startDate ? `to ${fmtDay(patch.startDate)}` : "(cleared)",
		]);
	}
	if (patch.labels && patch.labels.join() !== task.labels.join()) {
		await checkLabels(actor.workspace.id, patch.labels);
		set.labels = [...new Set(patch.labels)];
		logs.push(["updated labels on"]);
	}
	if (
		patch.estimate !== undefined &&
		(patch.estimate ?? null) !== task.estimate
	) {
		set.estimate = patch.estimate || null;
		logs.push(["estimated", patch.estimate || "none"]);
	}
	if (patch.recur !== undefined && (patch.recur ?? null) !== task.recur) {
		set.recur = patch.recur || null;
		logs.push([
			"set repeat on",
			patch.recur ? patch.recur.toLowerCase() : "off",
		]);
	}
	if (patch.sortOrder !== undefined) set.sort_order = patch.sortOrder;

	let updated = task;
	let statusApplied = false;
	if (Object.keys(set).length) {
		// Two people finishing a task at once: only the one whose write flips the status
		// logs it and schedules the next repeat; the other's remaining fields still apply.
		const [row] = await db
			.update(tables.task)
			.set(set)
			.where(
				and(
					eq(tables.task.id, task.id),
					set.status ? ne(tables.task.status, set.status) : undefined,
				),
			)
			.returning();
		if (row) {
			updated = row;
			statusApplied = !!set.status;
		} else if (set.status) {
			const { status: _s, completed_at: _c, ...rest } = set;
			if (Object.keys(rest).length) {
				const [other] = await db
					.update(tables.task)
					.set(rest)
					.where(eq(tables.task.id, task.id))
					.returning();
				if (other) updated = other;
			}
		}
	}
	if (statusApplied) logs.splice(statusAt, 0, ...statusLogs);
	if (patch.sortOrder !== undefined) updated = await spaceOut(updated);
	if (patch.assigneeId !== undefined || patch.assigneeIds !== undefined) {
		const next = assigneesOf(patch);
		// lock the task so two edits at once can't leave a mix of both lists
		const { added, removed } = await db.transaction(async (tx) => {
			await tx
				.select({ id: tables.task.id })
				.from(tables.task)
				.where(eq(tables.task.id, task.id))
				.for("update");
			return setAssignees(tx, task.id, next);
		});
		if (added.length || removed.length) {
			const names = (
				await Promise.all(added.map((m) => memberName(m)))
			).flatMap((p) => (p ? [p.name] : []));
			const extra = names.length
				? `to ${names.join(", ")}`
				: next.length
					? "(removed someone)"
					: "(unassigned)";
			logs.push([
				task.parent_task_id ? "assigned a subtask on" : "assigned",
				extra,
			]);
			for (const m of added) await notifyAssignee(actor, updated, m);
		}
	}
	// a rename reads "renamed <old name> to “<new name>”"
	for (const [verb, extra] of logs)
		await taskActivity(
			actor,
			verb === "renamed" ? { ...updated, name: task.name } : updated,
			verb,
			extra,
		);

	if (statusApplied || set.labels)
		updated = await runAutomations(actor, task, updated);

	if (statusApplied && set.status === STATUS.COMPLETED && !task.parent_task_id)
		await celebrateQuest(actor.workspace.id, actor.workspace.memberId ?? "");
	if (
		statusApplied &&
		set.status === STATUS.COMPLETED &&
		(await repeatNext(actor, updated))
	)
		return { ...updated, recur: null };
	return updated;
}

/**
 * A repeating task comes back: the next copy is due one interval later. The repeat moves
 * to the copy, so completing this one again (or twice at once) makes no extra copy.
 */
async function repeatNext(actor: Actor, updated: TaskRow) {
	if (!updated.recur || !updated.due_date) return false;
	const handedOn = await db
		.update(tables.task)
		.set({ recur: null })
		.where(and(eq(tables.task.id, updated.id), isNotNull(tables.task.recur)))
		.returning({ id: tables.task.id });
	if (!handedOn.length) return false;
	const due = nextDue(updated.due_date, updated.recur);
	// the next one keeps the same lead time between its start and due dates
	const start = updated.start_date
		? new Date(
				due.getTime() -
					(updated.due_date.getTime() - updated.start_date.getTime()),
			)
		: due;
	const assignees = await db
		.select({ memberId: tables.task_assignees.member_id })
		.from(tables.task_assignees)
		.where(
			and(
				eq(tables.task_assignees.task_id, updated.id),
				isNull(tables.task_assignees.deleted_at),
			),
		);
	await insertTask(actor, {
		projectId: updated.project_id,
		title: updated.name,
		description: updated.description,
		status: STATUS.TODO,
		priority: updated.priority,
		assigneeIds: assignees.map((a) => a.memberId),
		dueDate: toDay(due),
		startDate: toDay(start),
		labels: updated.labels,
		estimate: updated.estimate,
		recur: updated.recur,
	});
	return true;
}

/** The feed line for a status change, the same way a single edit words it. */
function statusLine(
	task: TaskRow,
	from: string,
	to: string,
): [string, string?] {
	const done = to === STATUS.COMPLETED;
	if (task.parent_task_id)
		return [
			done ? "completed subtask on" : "reopened subtask on",
			`“${task.name}”`,
		];
	if (done) return ["completed"];
	if (from === STATUS.COMPLETED) return ["reopened"];
	return ["moved", `from ${taskStatus(from).name} to ${taskStatus(to).name}`];
}

/**
 * The same edit (status, priority, assignee) on many tasks at once: one statement per
 * field and one insert for all feed lines and notifications, inside one transaction, so a
 * big batch is quick and either fully applies or not at all. Feed lines and notifications
 * match what single edits write.
 */
// ---- automations (ZAD-158) --------------------------------------------------

const labelName = async (id: string) => {
	const built = LABELS.find((l) => l.id === id);
	if (built) return built.name;
	const [t] = await db
		.select({ name: tables.tag.name })
		.from(tables.tag)
		.where(eq(tables.tag.id, id));
	return t?.name ?? id;
};

/**
 * Runs the project's automations that a change to a task set off (a new status, a label it
 * didn't have). What they do is done as the person who made the change, and doesn't set off
 * more rules, so two rules can't loop.
 */
async function runAutomations(
	actor: Actor,
	before: { status: string; labels: string[] },
	task: TaskRow,
) {
	const [p] = await db
		.select({
			rules: tables.project.automations,
			leadId: tables.project.lead_id,
		})
		.from(tables.project)
		.where(eq(tables.project.id, task.project_id));
	const fired = firedBy((p?.rules ?? []) as Automation[], before, task);
	let t = task;
	for (const rule of fired) {
		const why =
			rule.trigger === "status"
				? `moved it to ${taskStatus(rule.triggerValue).name}`
				: `added the ${await labelName(rule.triggerValue)} label to it`;
		try {
			t = await automate(actor, t, rule, p?.leadId ?? null, why);
		} catch {
			// a rule that no longer fits (the person left, the label was deleted) is skipped
		}
	}
	return t;
}

const BY_RULE = "· automation";

async function automate(
	actor: Actor,
	task: TaskRow,
	rule: Automation,
	leadId: string | null,
	why: string,
): Promise<TaskRow> {
	const v = rule.actionValue;
	if (rule.action === "notify") {
		const memberIds =
			v === "lead"
				? leadId
					? [leadId]
					: []
				: v === "assignees"
					? (
							await db
								.select({ id: tables.task_assignees.member_id })
								.from(tables.task_assignees)
								.where(
									and(
										eq(tables.task_assignees.task_id, task.id),
										isNull(tables.task_assignees.deleted_at),
									),
								)
						).map((r) => r.id)
					: [v];
		// the notice names the task, so only current members who can see the project get it
		const sees = await projectAudience(task.project_id);
		const people = memberIds.length
			? (
					await db
						.select({
							memberId: tables.workspace_members.id,
							role: tables.workspace_members.role,
							userId: tables.workspace_members.user_id,
						})
						.from(tables.workspace_members)
						.where(
							and(
								inArray(tables.workspace_members.id, memberIds),
								eq(tables.workspace_members.workspace_id, actor.workspace.id),
								isNull(tables.workspace_members.deleted_at),
							),
						)
				).filter((m) => m.userId !== actor.userId && sees(m))
			: [];
		await notify(
			db,
			people.map((m) => ({
				user_id: m.userId,
				workspace_id: actor.workspace.id,
				actor_id: actor.userId,
				type: "update",
				text: why,
				snippet: "One of this project's automations let you know.",
				task_id: task.id,
				project_id: task.project_id,
			})),
		);
		return task;
	}
	if (rule.action === "assign") {
		await checkAssignee(actor.workspace.id, task.project_id, v);
		const { added } = await db.transaction(async (tx) => {
			await tx
				.select({ id: tables.task.id })
				.from(tables.task)
				.where(eq(tables.task.id, task.id))
				.for("update");
			const had = await tx
				.select({ id: tables.task_assignees.member_id })
				.from(tables.task_assignees)
				.where(
					and(
						eq(tables.task_assignees.task_id, task.id),
						isNull(tables.task_assignees.deleted_at),
					),
				);
			return setAssignees(tx, task.id, [
				...new Set([...had.map((r) => r.id), v]),
			]);
		});
		if (added.length) {
			const person = await memberName(v);
			await taskActivity(
				actor,
				task,
				"assigned",
				`to ${person?.name} ${BY_RULE}`,
			);
			await notifyAssignee(actor, task, v);
		}
		return task;
	}
	const set: Partial<typeof tables.task.$inferInsert> = {};
	let extra = "";
	let verb = "";
	if (rule.action === "label") {
		if (task.labels.includes(v)) return task;
		await checkLabels(actor.workspace.id, [v]);
		set.labels = [...task.labels, v];
		verb = "updated labels on";
		extra = BY_RULE;
	} else if (rule.action === "priority") {
		if (task.priority === v) return task;
		set.priority = v as PRIORITY;
		verb = "changed priority of";
		extra = `to ${priorityOf(v).name} ${BY_RULE}`;
	} else if (rule.action === "status") {
		if (task.status === v) return task;
		set.status = v as STATUS;
		set.completed_at = v === STATUS.COMPLETED ? new Date() : null;
		verb = "moved";
		extra = `from ${taskStatus(task.status).name} to ${taskStatus(v).name} ${BY_RULE}`;
	} else return task;
	const [row] = await db
		.update(tables.task)
		.set(set)
		.where(eq(tables.task.id, task.id))
		.returning();
	if (!row) return task;
	await taskActivity(actor, row, verb, extra);
	return row;
}

async function bulkPatch(
	actorFor: (task: TaskRow) => Actor,
	tasks: TaskRow[],
	patch: {
		status?: string | null;
		priority?: string | null;
		assigneeId?: string | null;
	},
) {
	const ids = tasks.map((t) => t.id);
	const before = new Map(tasks.map((t) => [t.id, t]));
	const lines: (typeof tables.activity.$inferInsert)[] = [];
	const line = (task: TaskRow, verb: string, extra?: string) => {
		const actor = actorFor(task);
		lines.push({
			workspace_id: actor.workspace.id,
			actor_id: actor.userId,
			kind: "task",
			verb,
			target: task.name,
			extra,
			project_id: task.project_id,
			task_id: task.parent_task_id ?? task.id,
		});
	};
	const person =
		patch.assigneeId !== undefined && patch.assigneeId
			? await memberName(patch.assigneeId)
			: null;

	// rows whose status this request changed, for the project's automations after
	let moved: TaskRow[] = [];
	const completed = await db.transaction(async (tx) => {
		let done: TaskRow[] = [];
		if (patch.status) {
			const status = patch.status as STATUS;
			// only rows whose status this request flips: two people finishing a task at
			// once log it (and repeat it) once
			const changed = await tx
				.update(tables.task)
				.set({
					status,
					completed_at: status === STATUS.COMPLETED ? new Date() : null,
				})
				.where(
					and(inArray(tables.task.id, ids), ne(tables.task.status, status)),
				)
				.returning();
			for (const row of changed) {
				const [verb, extra] = statusLine(
					row,
					before.get(row.id)?.status ?? row.status,
					status,
				);
				line(row, verb, extra);
			}
			if (status === STATUS.COMPLETED) done = changed;
			moved = changed;
		}
		if (patch.priority) {
			const priority = patch.priority as PRIORITY;
			const changed = await tx
				.update(tables.task)
				.set({ priority })
				.where(
					and(inArray(tables.task.id, ids), ne(tables.task.priority, priority)),
				)
				.returning();
			for (const row of changed)
				line(row, "changed priority of", `to ${priorityOf(priority).name}`);
		}
		if (patch.assigneeId !== undefined) {
			const next = patch.assigneeId || null;
			// lock the tasks so a single assign running at the same time can't leave two rows
			await tx
				.select({ id: tables.task.id })
				.from(tables.task)
				.where(inArray(tables.task.id, ids))
				.for("update");
			// everyone on each task: it's unchanged only if that's exactly `next` already (or nobody)
			const current = new Map<string, string[]>();
			for (const r of await tx
				.select({
					taskId: tables.task_assignees.task_id,
					memberId: tables.task_assignees.member_id,
				})
				.from(tables.task_assignees)
				.where(
					and(
						inArray(tables.task_assignees.task_id, ids),
						isNull(tables.task_assignees.deleted_at),
					),
				))
				current.set(r.taskId, [...(current.get(r.taskId) ?? []), r.memberId]);
			const changed = tasks.filter(
				(t) => (current.get(t.id) ?? []).join() !== (next ? [next] : []).join(),
			);
			if (changed.length) {
				const changedIds = changed.map((t) => t.id);
				await tx
					.update(tables.task_assignees)
					.set({ deleted_at: new Date() })
					.where(
						and(
							inArray(tables.task_assignees.task_id, changedIds),
							isNull(tables.task_assignees.deleted_at),
						),
					);
				if (next)
					await tx.insert(tables.task_assignees).values(
						changedIds.map((task_id) => ({
							task_id,
							member_id: next,
							assigned_at: new Date(),
						})),
					);
				for (const t of changed) {
					const to = person ? `to ${person.name}` : "(unassigned)";
					line(t, t.parent_task_id ? "assigned a subtask on" : "assigned", to);
				}
				const notice = person;
				if (notice)
					await notify(
						tx,
						changed
							.filter((t) => notice.userId !== actorFor(t).userId)
							.map((t) => ({
								user_id: notice.userId,
								workspace_id: actorFor(t).workspace.id,
								actor_id: actorFor(t).userId,
								type: "assign",
								text: "assigned you",
								task_id: t.id,
								project_id: t.project_id,
							})),
					);
			}
		}
		if (lines.length) await tx.insert(tables.activity).values(lines);
		return done;
	});

	for (const row of moved) {
		const was = before.get(row.id);
		if (was) await runAutomations(actorFor(row), was, row);
	}
	// next copies of repeating tasks that were just finished (usually none or a few)
	for (const row of completed) await repeatNext(actorFor(row), row);
	const closer = completed.find((row) => !row.parent_task_id);
	if (closer) {
		const { workspace } = actorFor(closer);
		await celebrateQuest(workspace.id, workspace.memberId ?? "");
	}
}

type NewTask = z.infer<typeof taskInput> & { sortOrder?: number };

/** Inserts a task with the next key number, its assignee, and the "created" line. */
async function insertTask(actor: Actor, input: NewTask) {
	await checkLabels(actor.workspace.id, input.labels);
	const task = await db.transaction(async (tx) => {
		const number = await nextNumber(tx, input.projectId);
		const [last] = await tx
			.select({ top: max(tables.task.sort_order) })
			.from(tables.task)
			.where(
				and(
					eq(tables.task.project_id, input.projectId),
					input.parentId
						? eq(tables.task.parent_task_id, input.parentId)
						: isNull(tables.task.parent_task_id),
				),
			);
		const status = (input.status ?? STATUS.TODO) as STATUS;
		const [task] = await tx
			.insert(tables.task)
			.values({
				project_id: input.projectId,
				parent_task_id: input.parentId || null,
				name: input.title,
				description: input.description || null,
				status,
				priority: (input.priority ?? PRIORITY.NONE) as PRIORITY,
				due_date: input.dueDate ? fromDay(input.dueDate) : null,
				start_date: input.startDate ? fromDay(input.startDate) : null,
				labels: input.labels ?? [],
				estimate: input.estimate || null,
				recur: input.recur || null,
				number,
				sort_order: input.sortOrder ?? (last?.top ?? 0) + 1,
				completed_at: status === STATUS.COMPLETED ? new Date() : null,
			})
			.returning();
		if (!task) throw createError("Task insert returned nothing");
		await setAssignees(tx, task.id, assigneesOf(input));
		if (input.parentId) {
			const [parent] = await tx
				.select()
				.from(tables.task)
				.where(eq(tables.task.id, input.parentId));
			if (parent)
				await taskActivity(
					actor,
					parent,
					"added subtask to",
					`“${task.name}”`,
					tx,
				);
		} else await taskActivity(actor, task, "created", undefined, tx);
		return task;
	});
	for (const m of assigneesOf(input)) await notifyAssignee(actor, task, m);
	return task;
}

/** Moves a task (and its subtasks) to another project, with fresh key numbers there. */
async function moveToProject(
	actor: Actor,
	task: TaskRow,
	projectId: string,
	title: string,
) {
	const sees = await projectAudience(projectId);
	// all or nothing, so a task and its subtasks never end up split across projects
	await db.transaction(async (tx) => {
		const children = await tx
			.select({ id: tables.task.id })
			.from(tables.task)
			.where(eq(tables.task.parent_task_id, task.id));
		for (const id of [task.id, ...children.map((c) => c.id)])
			await tx
				.update(tables.task)
				.set({ project_id: projectId, number: await nextNumber(tx, projectId) })
				.where(eq(tables.task.id, id));
		// its files follow it
		await tx
			.update(tables.task_attachment)
			.set({ project_id: projectId })
			.where(
				inArray(tables.task_attachment.task_id, [
					task.id,
					...children.map((c) => c.id),
				]),
			);
		// so does its chat (and its subtasks'): who reads it follows the project it's in now
		await tx
			.update(tables.chat_channel)
			.set({ project_id: projectId })
			.where(
				inArray(tables.chat_channel.task_id, [
					task.id,
					...children.map((c) => c.id),
				]),
			);
		// assignees who can't see the new project come off it (a repeat or copy would assign
		// them again, and every notification names the task and project)
		const ids = [task.id, ...children.map((c) => c.id)];
		const assigned = await tx
			.select({
				memberId: tables.task_assignees.member_id,
				role: tables.workspace_members.role,
			})
			.from(tables.task_assignees)
			.innerJoin(
				tables.workspace_members,
				eq(tables.workspace_members.id, tables.task_assignees.member_id),
			)
			.where(
				and(
					inArray(tables.task_assignees.task_id, ids),
					isNull(tables.task_assignees.deleted_at),
				),
			);
		const gone = assigned.filter((a) => !sees(a)).map((a) => a.memberId);
		if (gone.length)
			await tx
				.update(tables.task_assignees)
				.set({ deleted_at: new Date() })
				.where(
					and(
						inArray(tables.task_assignees.task_id, ids),
						inArray(tables.task_assignees.member_id, gone),
						isNull(tables.task_assignees.deleted_at),
					),
				);
		await tx
			.delete(tables.task_dependency)
			.where(eq(tables.task_dependency.task_id, task.id));
		await tx
			.delete(tables.task_dependency)
			.where(eq(tables.task_dependency.depends_on_id, task.id));
		await taskActivity(
			actor,
			{ ...task, project_id: projectId },
			"moved",
			`to ${title}`,
			tx,
		);
	});
}

export const tasksResolvers = {
	Task: {
		key: (t: Enriched) => taskKey(t.projectKey, t.number),
		projectId: (t: TaskRow) => t.project_id,
		parentId: (t: TaskRow) => t.parent_task_id,
		startDate: (t: TaskRow) => toDay(t.start_date),
		sortOrder: (t: TaskRow) => t.sort_order,
		completedAt: (t: TaskRow) => t.completed_at?.toISOString() ?? null,
		archivedAt: (t: TaskRow) => t.archived_at?.toISOString() ?? null,
		createdAt: (t: TaskRow) => t.created_at.toISOString(),
		updatedAt: (t: TaskRow) => t.updated_at.toISOString(),
		subtasks: (t: TaskRow, _: unknown, ctx: GraphQLContext) =>
			enrichTasks(eq(tables.task.parent_task_id, t.id), requireUser(ctx).id),
	},
	Project: {
		// the project's open, unarchived top-level tasks (overview "Coming up", counts)
		tasks: (p: { id: string }, _: unknown, ctx: GraphQLContext) =>
			enrichTasks(
				and(
					eq(tables.task.project_id, p.id),
					isNull(tables.task.parent_task_id),
					isNull(tables.task.archived_at),
				),
				requireUser(ctx).id,
			),
	},
	Workspace: {
		// shortcut: returns every visible top-level task, unpaginated (fine for a few thousand
		// per workspace); add a limit or cursor before workspaces grow past that
		tasks: (
			w: Workspace,
			args: {
				projectId?: string | null;
				assigneeId?: string | null;
				includeArchived?: boolean | null;
			},
			ctx: GraphQLContext,
		) =>
			enrichTasks(
				and(
					eq(tables.project.workspace_id, w.id),
					projectScope(w),
					isNull(tables.task.parent_task_id),
					args.includeArchived ? undefined : isNull(tables.task.archived_at),
					// an archived project's tasks only show on that project's own page
					args.projectId ? undefined : isNull(tables.project.archived_at),
					args.projectId
						? eq(tables.task.project_id, args.projectId)
						: undefined,
					args.assigneeId
						? inArray(
								tables.task.id,
								db
									.select({ id: tables.task_assignees.task_id })
									.from(tables.task_assignees)
									.where(
										and(
											eq(tables.task_assignees.member_id, args.assigneeId),
											isNull(tables.task_assignees.deleted_at),
										),
									),
							)
						: undefined,
				),
				requireUser(ctx).id,
			),
		myOpenTasks: async (w: Workspace) => {
			const [row] = await db
				.select({ n: count() })
				.from(tables.task)
				.innerJoin(
					tables.project,
					eq(tables.project.id, tables.task.project_id),
				)
				.innerJoin(
					tables.task_assignees,
					and(
						eq(tables.task_assignees.task_id, tables.task.id),
						isNull(tables.task_assignees.deleted_at),
					),
				)
				.where(
					and(
						eq(tables.project.workspace_id, w.id),
						projectScope(w),
						isNull(tables.project.deleted_at),
						isNull(tables.project.archived_at),
						isNull(tables.task.deleted_at),
						isNull(tables.task.archived_at),
						isNull(tables.task.parent_task_id),
						eq(tables.task_assignees.member_id, w.memberId ?? ""),
						notInArray(tables.task.status, [
							STATUS.COMPLETED,
							STATUS.ABANDONED,
						]),
					),
				);
			return row?.n ?? 0;
		},
		archivedCount: async (w: Workspace) => {
			const visible = and(
				eq(tables.project.workspace_id, w.id),
				projectScope(w),
				isNull(tables.project.deleted_at),
			);
			const [[tasks], [projects]] = await Promise.all([
				db
					.select({ n: count() })
					.from(tables.task)
					.innerJoin(
						tables.project,
						eq(tables.project.id, tables.task.project_id),
					)
					.where(
						and(
							visible,
							isNull(tables.project.archived_at),
							isNull(tables.task.deleted_at),
							isNull(tables.task.parent_task_id),
							isNotNull(tables.task.archived_at),
						),
					),
				db
					.select({ n: count() })
					.from(tables.project)
					.where(and(visible, isNotNull(tables.project.archived_at))),
			]);
			return (tasks?.n ?? 0) + (projects?.n ?? 0);
		},
		task: async (w: Workspace, args: { id: string }, ctx: GraphQLContext) => {
			const [task] = await enrichTasks(
				and(
					eq(tables.task.id, args.id),
					eq(tables.project.workspace_id, w.id),
					projectScope(w),
				),
				requireUser(ctx).id,
			);
			return task ?? null;
		},
	},
	Mutation: {
		createTask: async (
			_: unknown,
			args: { slug: string; input: unknown },
			ctx: GraphQLContext,
		) => {
			const input = parse(taskInput, args.input);
			const { user, workspace } = await requireProject(
				ctx,
				args.slug,
				input.projectId,
				{
					right: "edit",
				},
			);
			for (const m of assigneesOf(input))
				await checkAssignee(workspace.id, input.projectId, m);
			if (input.parentId) {
				const [parent] = await db
					.select()
					.from(tables.task)
					.where(
						and(
							eq(tables.task.id, input.parentId),
							isNull(tables.task.deleted_at),
						),
					);
				if (!parent || parent.project_id !== input.projectId)
					badInput("A subtask belongs to a task in the same project");
				if (parent.parent_task_id) badInput("Subtasks can't have subtasks");
			}
			const actor = { workspace, userId: user.id };
			const template = input.templateId
				? await findTemplate(workspace.id, input.templateId)
				: null;
			if (input.templateId && !template) badInput("That template is gone");
			if (template && input.parentId)
				badInput("Templates make tasks, not subtasks");
			const task = await insertTask(
				actor,
				template
					? {
							...input,
							description: input.description ?? template.description,
							priority: input.priority ?? template.priority,
							labels: input.labels ?? template.labels,
							estimate: input.estimate ?? template.estimate,
						}
					: input,
			);
			for (const title of template?.subtasks ?? [])
				await insertTask(actor, {
					projectId: task.project_id,
					parentId: task.id,
					title,
				});
			return enrichOne(task.id, user.id);
		},

		updateTask: async (
			_: unknown,
			args: { slug: string; id: string; patch: unknown },
			ctx: GraphQLContext,
		) => {
			const patch = parse(taskPatch, args.patch);
			const { user, workspace, task } = await requireTask(
				ctx,
				args.slug,
				args.id,
				"edit",
			);
			const actor = { workspace, userId: user.id };
			if (patch.projectId && patch.projectId !== task.project_id) {
				if (task.parent_task_id) badInput("Move the parent task instead");
				const target = await requireProject(ctx, args.slug, patch.projectId, {
					right: "edit",
				});
				// checked against where it's going, before it moves
				await checkAssignees(actor, patch.projectId, patch);
				await moveToProject(actor, task, patch.projectId, target.project.title);
			}
			await applyPatch(
				actor,
				{ ...task, project_id: patch.projectId ?? task.project_id },
				patch,
			);
			return enrichOne(task.id, user.id);
		},

		bulkUpdateTasks: async (
			_: unknown,
			args: { slug: string; ids: string[]; patch: unknown },
			ctx: GraphQLContext,
		) => {
			const patch = parse(
				taskPatch.pick({ status: true, priority: true, assigneeId: true }),
				args.patch,
			);
			if (args.ids.length > 500) badInput("Update up to 500 tasks at a time");
			const ids = [...new Set(args.ids)];
			// an empty list still has to come from someone in this workspace
			if (!ids.length) {
				await requireWorkspace(ctx, args.slug);
				return 0;
			}
			// access is checked for every task before anything changes
			const { user, tasks, checked } = await requireTasks(
				ctx,
				args.slug,
				ids,
				"edit",
			);
			const actorFor = (task: TaskRow) => ({
				workspace: (checked.get(task.project_id) as { workspace: Workspace })
					.workspace,
				userId: user.id,
			});
			// a bad assignee fails before any task changes, not halfway through the list
			if (patch.assigneeId)
				for (const projectId of new Set(tasks.map((t) => t.project_id))) {
					const task = tasks.find((t) => t.project_id === projectId) as TaskRow;
					await checkAssignee(
						actorFor(task).workspace.id,
						projectId,
						patch.assigneeId,
					);
				}
			await bulkPatch(actorFor, tasks, patch);
			return tasks.length;
		},

		deleteTasks: async (
			_: unknown,
			args: { slug: string; ids: string[] },
			ctx: GraphQLContext,
		) => {
			if (args.ids.length > 500) badInput("Delete up to 500 tasks at a time");
			const ids = [...new Set(args.ids)];
			if (!ids.length) {
				await requireWorkspace(ctx, args.slug);
				return 0;
			}
			await requireTasks(ctx, args.slug, ids, "edit");
			// all or nothing: the tasks and their subtasks. Stars stay (a deleted task isn't shown),
			// so Undo brings them back too
			await db.transaction(async (tx) => {
				const now = new Date();
				await tx
					.update(tables.task)
					.set({ deleted_at: now })
					.where(
						and(
							inArray(tables.task.parent_task_id, ids),
							isNull(tables.task.deleted_at),
						),
					);
				await tx
					.update(tables.task)
					.set({ deleted_at: now })
					.where(inArray(tables.task.id, ids));
			});
			// their GitHub issues close (deleting logs no activity, so queued here)
			for (const id of ids) queueGitHubSync(id);
			return ids.length;
		},

		restoreTasks: async (
			_: unknown,
			args: { slug: string; ids: string[] },
			ctx: GraphQLContext,
		) => {
			if (args.ids.length > 500) badInput("Restore up to 500 tasks at a time");
			const ids = [...new Set(args.ids)];
			await requireWorkspace(ctx, args.slug);
			if (!ids.length) return 0;
			const rows = await db
				.select({
					id: tables.task.id,
					projectId: tables.task.project_id,
					deletedAt: tables.task.deleted_at,
				})
				.from(tables.task)
				.where(
					and(inArray(tables.task.id, ids), isNotNull(tables.task.deleted_at)),
				);
			if (rows.length !== ids.length) badInput("Task not found");
			// the same right deleting took, in each task's project (which must be in this workspace)
			for (const projectId of new Set(rows.map((r) => r.projectId)))
				await requireProject(ctx, args.slug, projectId, { right: "edit" });
			await db.transaction(async (tx) => {
				for (const r of rows)
					await tx
						.update(tables.task)
						.set({ deleted_at: null })
						.where(
							or(
								eq(tables.task.id, r.id),
								// its subtasks that went with it, not ones deleted earlier on their own
								and(
									eq(tables.task.parent_task_id, r.id),
									eq(tables.task.deleted_at, r.deletedAt as Date),
								),
							),
						);
			});
			// their GitHub issues reopen
			for (const id of ids) queueGitHubSync(id);
			return ids.length;
		},

		archiveTask: async (
			_: unknown,
			args: { slug: string; id: string; archived: boolean },
			ctx: GraphQLContext,
		) => {
			const { user, workspace, task } = await requireTask(
				ctx,
				args.slug,
				args.id,
				"edit",
			);
			if (args.archived !== !!task.archived_at) {
				await db
					.update(tables.task)
					.set({ archived_at: args.archived ? new Date() : null })
					.where(eq(tables.task.id, task.id));
				await taskActivity(
					{ workspace, userId: user.id },
					task,
					args.archived ? "archived" : "restored",
				);
			}
			return enrichOne(task.id, user.id);
		},

		duplicateTask: async (
			_: unknown,
			args: { slug: string; id: string },
			ctx: GraphQLContext,
		) => {
			const { user, workspace, task } = await requireTask(
				ctx,
				args.slug,
				args.id,
				"edit",
			);
			const actor = { workspace, userId: user.id };
			const [source] = await enrichTasks(eq(tables.task.id, task.id), user.id);
			const copy = await insertTask(actor, {
				projectId: task.project_id,
				parentId: task.parent_task_id,
				title: `${task.name} (copy)`,
				description: task.description,
				status: task.status,
				priority: task.priority,
				assigneeIds: source?.assigneeIds ?? [],
				dueDate: toDay(task.due_date),
				startDate: toDay(task.start_date),
				labels: task.labels,
				estimate: task.estimate,
				recur: task.recur,
				sortOrder: task.sort_order + 0.5,
			});
			// subtasks come along, still open
			const children = await db
				.select()
				.from(tables.task)
				.where(
					and(
						eq(tables.task.parent_task_id, task.id),
						isNull(tables.task.deleted_at),
					),
				)
				.orderBy(asc(tables.task.sort_order));
			for (const child of children)
				await insertTask(actor, {
					projectId: task.project_id,
					parentId: copy.id,
					title: child.name,
					status: STATUS.TODO,
					dueDate: toDay(child.due_date),
				});
			return enrichOne(copy.id, user.id);
		},

		setDependencies: async (
			_: unknown,
			args: { slug: string; id: string; dependsOn: string[] },
			ctx: GraphQLContext,
		) => {
			const { user, workspace, task } = await requireTask(
				ctx,
				args.slug,
				args.id,
				"edit",
			);
			const ids = [...new Set(args.dependsOn)].filter((id) => id !== task.id);
			if (ids.length) {
				const same = await db
					.select({ id: tables.task.id })
					.from(tables.task)
					.where(
						and(
							inArray(tables.task.id, ids),
							eq(tables.task.project_id, task.project_id),
							isNull(tables.task.deleted_at),
						),
					);
				if (same.length !== ids.length)
					badInput("A task can only wait on tasks in the same project");
			}
			// replace the list in one go: a double click or a crash can't leave it half-written
			await db.transaction(async (tx) => {
				// one dependency change per project at a time, checked inside the write: two at once
				// (A waits on B, B waits on A) would each pass a check made beforehand
				await tx.execute(
					sql`select pg_advisory_xact_lock(hashtext(${`deps:${task.project_id}`}))`,
				);
				// a task can't wait on something that (through others) waits on it
				if (ids.length) {
					const loop = await tx.execute<{ id: string }>(sql`
						with recursive up as (
							select task_id as id from ${tables.task_dependency}
							where depends_on_id = ${task.id}
							union
							select d.task_id from ${tables.task_dependency} d join up on d.depends_on_id = up.id
						)
						select id from up
					`);
					if ([...loop].some((r) => ids.includes(r.id)))
						badInput("That would make tasks wait on each other");
				}
				await tx
					.delete(tables.task_dependency)
					.where(eq(tables.task_dependency.task_id, task.id));
				if (ids.length)
					await tx
						.insert(tables.task_dependency)
						.values(
							ids.map((depends_on_id) => ({ task_id: task.id, depends_on_id })),
						)
						.onConflictDoNothing();
			});
			await taskActivity(
				{ workspace, userId: user.id },
				task,
				"updated dependencies of",
			);
			return enrichOne(task.id, user.id);
		},

		toggleTaskFavorite: async (
			_: unknown,
			args: { slug: string; id: string },
			ctx: GraphQLContext,
		) => {
			const { user, workspace, task } = await requireTask(
				ctx,
				args.slug,
				args.id,
			);
			const where = and(
				eq(tables.favorite.user_id, user.id),
				eq(tables.favorite.entity_type, "task"),
				eq(tables.favorite.entity_id, task.id),
			);
			const [existing] = await db
				.select({ id: tables.favorite.id })
				.from(tables.favorite)
				.where(where);
			if (existing) {
				await db.delete(tables.favorite).where(where);
				return false;
			}
			await db
				.insert(tables.favorite)
				.values({
					user_id: user.id,
					workspace_id: workspace.id,
					entity_type: "task",
					entity_id: task.id,
				})
				// a double click: the first insert won, which is the same result
				.onConflictDoNothing();
			return true;
		},
	},
};
