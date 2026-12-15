import { QueryClient } from "@tanstack/query-core";
import {
	type QueryCollectionUtils,
	queryCollectionOptions,
} from "@tanstack/query-db-collection";
import {
	type Collection,
	createCollection,
	type DeleteMutationFnParams,
	type InsertMutationFnParams,
	type UpdateMutationFnParams,
} from "@tanstack/react-db";
import {
	MARK_ALL_NOTIFICATIONS_READ,
	type NotificationItem,
	NOTIFICATIONS,
	PROJECTS,
	SET_NOTIFICATION_READ,
	BULK_UPDATE_TASKS,
	DELETE_TASKS,
	TASKS,
	type TaskItem,
	type TaskPatch,
	UPDATE_TASK,
} from "@zadaci/shared/graphql/operations";
import { graphql, OFFLINE } from "./api";
import { AppState } from "react-native";
import { flushOutbox, queueIfOffline, sendOrQueue, waiting } from "./outbox";
import { persist, persistLocal } from "./persist";
// registers how files kept offline are uploaded, before anything waiting is sent
import "./upload";

// The workspace's data as local collections (TanStack DB): screens read them live, edits show at
// once and are put back by themselves if the server refuses, and on the phone they're kept so
// the app opens with the last data, offline too.

// No connection: keep trying (every 30s at most) rather than fail. A failed first load puts a
// collection in an error state that refuses edits and never recovers, and hides the saved rows.
export const queryClient = new QueryClient({
	defaultOptions: {
		queries: {
			retry: (count, error) => error.message === OFFLINE || count < 3,
			retryDelay: (count) => Math.min(1000 * 2 ** count, 30_000),
		},
	},
});
// pull to refresh stops waiting after this; the retries go on in the background
const RELOAD_WAIT = 10_000;

type Row = object;
// what the sets need of any collection: refetching and letting go
type Rows = {
	utils: { refetch: () => Promise<unknown> };
	cleanup: () => Promise<void>;
};

/**
 * Several collections filled from one request: whichever loads first fetches it, the others
 * share the answer. `name` scopes the saved rows (one table per collection on the phone).
 */
export function source<Data>(
	owner: string,
	name: string,
	fetch: () => Promise<Data>,
) {
	const key = ["source", owner, name];
	const answer = () =>
		queryClient.fetchQuery({
			queryKey: key,
			// edits made offline reach the server first, so the answer already has them
			queryFn: () => flushOutbox(owner).then(fetch, fetch),
			staleTime: 2000,
		});
	const table = <T extends Row>(
		part: string,
		select: (d: Data) => T[],
		getKey: (row: T) => string,
		on: {
			onInsert?: (p: InsertMutationFnParams<T, string>) => Promise<unknown>;
			onUpdate?: (p: UpdateMutationFnParams<T, string>) => Promise<unknown>;
			onDelete?: (p: DeleteMutationFnParams<T, string>) => Promise<unknown>;
		} = {},
	) =>
		createCollection(
			persist(
				owner,
				`${name}:${part}`,
				queryCollectionOptions({
					queryKey: [...key, part],
					queryFn: answer,
					select,
					getKey,
					queryClient,
					...on,
					// the overloads can't follow `select` through this generic; the result is typed below
				} as unknown as Parameters<typeof queryCollectionOptions>[0]),
			),
		) as unknown as Collection<T, string, QueryCollectionUtils<T, string>>;
	/** The source's answer is out of date: fetch it again and refill every collection. */
	const stale = () =>
		queryClient.invalidateQueries({ queryKey: key, refetchType: "none" });
	return { table, stale };
}

export const byId = (r: { id: string }) => r.id;

export function build<C extends Record<string, Rows>>(
	c: C,
	stale: () => Promise<void>,
) {
	const all = Object.values(c);
	return {
		...c,
		all,
		/** Pull to refresh, coming back to a screen, or a change made elsewhere. */
		reload: async () => {
			await stale();
			await Promise.race([
				Promise.all(all.map((x) => x.utils.refetch())),
				new Promise((done) => setTimeout(done, RELOAD_WAIT)),
			]);
		},
	};
}

/** A workspace's tasks (or one project's, archived projects too) with their projects and people. */
function tasksSet(owner: string, slug: string, projectId?: string) {
	const { table, stale } = source(
		owner,
		`${slug}:tasks:${projectId ?? "all"}`,
		() => graphql(TASKS, { slug, projectId }),
	);
	const tasks = table("tasks", (d) => d.workspace?.tasks ?? [], byId, {
		onUpdate: async ({
			transaction,
		}: UpdateMutationFnParams<TaskItem, string>) => {
			const bulk = (transaction.mutations[0]?.metadata as { bulk?: TaskPatch })
				?.bulk;
			// many tasks given one change (the list's bulk bar) go as one request
			const sent = bulk
				? [
						await sendOrQueue(owner, BULK_UPDATE_TASKS, {
							slug,
							ids: transaction.mutations.map((m) => String(m.key)),
							patch: bulk,
						}),
					]
				: await Promise.all(
						transaction.mutations.map((m) => {
							// the app's rows call it name; the API's patch calls it title
							const { name, ...patch } = m.changes;
							return sendOrQueue(owner, UPDATE_TASK, {
								slug,
								id: String(m.key),
								patch: name === undefined ? patch : { ...patch, title: name },
							});
						}),
					);
			if (sent.includes("queued")) {
				// offline: the edit stays as made (and saved) until the server has it
				tasks.utils.writeUpdate(transaction.mutations.map((m) => m.modified));
				return { refetch: false };
			}
			// what the server works out from the change (completedAt, a repeat's next task) shows
			// here, and every other list of these tasks catches up
			await staleTasks(owner, slug, projectsOf(transaction.mutations));
		},
		onDelete: async ({
			transaction,
		}: DeleteMutationFnParams<TaskItem, string>) => {
			const ids = transaction.mutations.map((m) => String(m.key));
			if (
				(await sendOrQueue(owner, DELETE_TASKS, { slug, ids })) === "queued"
			) {
				tasks.utils.writeDelete(ids);
				return { refetch: false };
			}
			await staleTasks(owner, slug, projectsOf(transaction.mutations));
		},
	});
	return build(
		{
			tasks,
			projects: table("projects", (d) => d.workspace?.projects ?? [], byId),
			members: table("members", (d) => d.workspace?.members ?? [], byId),
			info: table(
				"info",
				(d) =>
					d.workspace ? [{ id: d.workspace.id, role: d.workspace.role }] : [],
				byId,
			),
		},
		stale,
	);
}

/** The projects page's data: projects with their progress, people and teams. */
function projectsSet(owner: string, slug: string) {
	const { table, stale } = source(owner, `${slug}:projects`, () =>
		graphql(PROJECTS, { slug }),
	);
	return build(
		{
			projects: table("projects", (d) => d.workspace?.projects ?? [], byId),
			stats: table(
				"stats",
				(d) => d.workspace?.projectStats ?? [],
				(s) => s.projectId,
			),
			members: table("members", (d) => d.workspace?.members ?? [], byId),
			teams: table("teams", (d) => d.workspace?.teams ?? [], byId),
			info: table(
				"info",
				(d) => {
					const w = d.workspace;
					return w ? [{ id: w.id, role: w.role, settings: w.settings }] : [];
				},
				byId,
			),
		},
		stale,
	);
}

/** The inbox: reading or unreading one shows at once. */
function inboxSet(owner: string, slug: string) {
	const { table, stale } = source(owner, `${slug}:inbox`, () =>
		graphql(NOTIFICATIONS, { slug, unread: false }),
	);
	const set = build(
		{
			notifications: table(
				"notifications",
				(d) => d.workspace?.notifications ?? [],
				byId,
				{
					onUpdate: async ({
						transaction,
					}: UpdateMutationFnParams<NotificationItem, string>) => {
						const ms = transaction.mutations;
						// many at once is "mark all as read"
						const sent =
							ms.length > 1
								? await sendOrQueue(owner, MARK_ALL_NOTIFICATIONS_READ, {
										slug,
									})
								: await sendOrQueue(owner, SET_NOTIFICATION_READ, {
										slug,
										id: String(ms[0].key),
										read: !!ms[0].modified.read,
									});
						if (sent === "queued") {
							set.notifications.utils.writeUpdate(ms.map((m) => m.modified));
							return { refetch: false };
						}
						await set.reload();
					},
				},
			),
		},
		stale,
	);
	return set;
}

/** A screen's whole answer from the server, kept under the query and variables it answers. */
export type Answer = { id: string; data: unknown; at: number };
/** An edit made on an answer: `run` sends it; if it throws, the edit is put back. */
export type AnswerEdit = { run?: () => Promise<unknown> };
const answerSets = new Map<string, Collection<Answer, string>>();
/** The account's saved answers (lib/query.ts reads and writes them): one table on the phone. */
export function answersOf(owner: string) {
	let c = answerSets.get(owner);
	if (!c) {
		const send = async ({
			transaction,
		}: {
			transaction: { mutations: { metadata?: unknown }[] };
		}) => {
			for (const m of transaction.mutations)
				await (m.metadata as AnswerEdit | undefined)?.run?.();
		};
		c = createCollection(
			persistLocal(owner, "answers", {
				getKey: (a: Answer) => a.id,
				onInsert: send,
				onUpdate: send,
			}) as unknown as Parameters<typeof createCollection>[0],
		) as unknown as Collection<Answer, string>;
		answerSets.set(owner, c);
	}
	return c;
}

const sets = new Map<
	string,
	{ owner: string; all: Rows[]; reload: () => Promise<void> }
>();
export function memo<S extends { all: Rows[]; reload: () => Promise<void> }>(
	owner: string,
	key: string,
	make: () => S,
): S {
	const k = `${owner}:${key}`;
	let s = sets.get(k) as (S & { owner: string }) | undefined;
	if (!s) {
		s = Object.assign(make(), { owner });
		sets.set(k, s);
	}
	return s;
}

export const taskData = (owner: string, slug: string, projectId?: string) =>
	memo(owner, `${slug}:tasks:${projectId ?? "all"}`, () =>
		tasksSet(owner, slug, projectId),
	);
export const projectData = (owner: string, slug: string) =>
	memo(owner, `${slug}:projects`, () => projectsSet(owner, slug));
export const inboxData = (owner: string, slug: string) =>
	memo(owner, `${slug}:inbox`, () => inboxSet(owner, slug));

/**
 * A task changed: the lists showing it fetch again (the workspace's, and its projects' when
 * given); every list of this workspace's tasks otherwise. A list not on screen catches up when
 * its screen comes back into view (useReload), so it needn't download now.
 */
export const staleTasks = (
	owner: string,
	slug: string,
	projectIds?: readonly string[],
) => {
	const base = `${owner}:${slug}:tasks:`;
	const keys = projectIds && ["all", ...projectIds].map((p) => base + p);
	return Promise.all(
		[...sets]
			.filter(([k]) => (keys ? keys.includes(k) : k.startsWith(base)))
			.map(([, s]) => s.reload()),
	).then(() => {});
};
/** The projects a batch of task changes touched, before and after (a move touches both). */
const projectsOf = (
	mutations: readonly { original: unknown; modified: unknown }[],
) =>
	mutations.flatMap((m) =>
		[m.original, m.modified].map(
			(t) => (t as Partial<TaskItem>)?.projectId ?? "",
		),
	);

/** Fetches everything loaded again (a change Zad made). */
export const reloadWorkspaceData = () =>
	Promise.all([...sets.values()].map((s) => s.reload().catch(() => {}))).then(
		() => {},
	);

/** Signing out or in as someone else: drop what's loaded for anyone but this account. */
export function keepDataOf(owner: string | null) {
	const stopped: Promise<void>[] = [];
	for (const [key, s] of sets) {
		if (s.owner === owner) continue;
		sets.delete(key);
		for (const x of s.all) stopped.push(x.cleanup());
	}
	for (const [key, c] of answerSets) {
		if (key === owner) continue;
		answerSets.delete(key);
		stopped.push(c.cleanup());
	}
	queryClient.removeQueries({ predicate: (q) => q.queryKey[1] !== owner });
	return Promise.allSettled(stopped).then(() => {});
}

// edits waiting for a connection go out (and everything reloads) every 20s, and on coming back to
// the app; fetching sends them first
const sendWaiting = () => {
	if ([...sets.values()].some((x) => waiting(x.owner) > 0))
		void reloadWorkspaceData();
};
setInterval(sendWaiting, 20_000);
AppState.addEventListener("change", (state) => {
	if (state === "active") sendWaiting();
});

type NewTask = {
	slug: string;
	input: TaskPatch & {
		projectId: string;
		title: string;
		parentId?: string | null;
	};
};

/**
 * Making a task failed for want of a connection: it's kept to send later and shows at once, under
 * a stand-in id the outbox swaps for the server's (so edits and subtasks made meanwhile follow it).
 * Returns that task, or null when it wasn't the connection (the caller's toast then).
 */
export async function addTaskOffline(
	owner: string | null,
	error: unknown,
): Promise<TaskItem | null> {
	const vars = (error as { op?: { variables: NewTask } }).op?.variables;
	if (!owner || !vars) return null;
	const id = `offline-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
	if (!(await queueIfOffline(owner, error, { creates: id }))) return null;
	const { slug, input } = vars;
	const now = new Date().toISOString();
	const task: TaskItem = {
		id,
		key: "",
		number: 0,
		name: input.title,
		status: input.status ?? "todo",
		priority: input.priority ?? "none",
		projectId: input.projectId,
		parentId: input.parentId ?? null,
		assigneeId: input.assigneeIds?.[0] ?? input.assigneeId ?? null,
		assigneeIds:
			input.assigneeIds ?? (input.assigneeId ? [input.assigneeId] : []),
		dueDate: input.dueDate ?? null,
		startDate: input.startDate ?? null,
		labels: input.labels ?? [],
		estimate: null,
		recur: input.recur ?? null,
		sortOrder: Number.MAX_SAFE_INTEGER,
		completedAt: null,
		archivedAt: null,
		createdAt: now,
		updatedAt: now,
		isFavorite: false,
		subtaskCount: 0,
		subtaskDone: 0,
		commentCount: 0,
		attachmentCount: 0,
		dependsOn: [],
	};
	// into the lists already open that show it (the workspace's, its project's); saved with them
	for (const p of ["all", input.projectId]) {
		const set = sets.get(`${owner}:${slug}:tasks:${p}`) as
			| ReturnType<typeof tasksSet>
			| undefined;
		try {
			set?.tasks.utils.writeInsert(task);
		} catch {
			// that list hasn't loaded yet: it gets the task from the server once it's sent
		}
	}
	return task;
}

/** A task archived or deleted offline: it leaves the lists now (saved so), the server hears later. */
export function dropTaskOffline(owner: string, slug: string, id: string) {
	for (const [key, set] of sets)
		if (key.startsWith(`${owner}:${slug}:tasks:`))
			try {
				const tasks = (set as unknown as ReturnType<typeof tasksSet>).tasks;
				if (tasks.has(id)) tasks.utils.writeDelete(id);
			} catch {
				// not loaded: nothing to take out
			}
}
