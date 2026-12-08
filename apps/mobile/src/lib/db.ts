import { QueryClient } from "@tanstack/query-core";
import { queryCollectionOptions } from "@tanstack/query-db-collection";
import {
	createCollection,
	type UpdateMutationFnParams,
} from "@tanstack/react-db";
import {
	TASKS,
	type TaskItem,
	UPDATE_TASK,
} from "@zadaci/shared/graphql/operations";
import { graphql } from "./api";
import { persist } from "./persist";

export const queryClient = new QueryClient();

/**
 * A workspace's tasks, projects and people as local collections: screens read them live, edits
 * show at once and are put back by themselves if the server refuses. One request fills all three.
 */
function build(owner: string, slug: string) {
	// the three collections share one answer: whichever asks first fetches, the others wait on it
	const answer = () =>
		queryClient.fetchQuery({
			queryKey: ["Tasks", owner, slug],
			queryFn: () => graphql(TASKS, { slug }),
			staleTime: 2000,
		});
	const ws = (d: Awaited<ReturnType<typeof answer>>) => d.workspace;
	const of = <T extends { id: string }, R extends string>(
		name: R,
		select: (d: Awaited<ReturnType<typeof answer>>) => T[],
		extra: object = {},
	) =>
		createCollection(
			persist(
				owner,
				`${slug}:${name}`,
				queryCollectionOptions({
					queryKey: ["ws", owner, slug, name],
					queryFn: answer,
					select,
					getKey: (row: T) => row.id,
					queryClient,
					...extra,
				}),
			),
		);

	const tasks = of("tasks", (d) => ws(d)?.tasks ?? [], {
		onUpdate: async ({
			transaction,
		}: UpdateMutationFnParams<TaskItem, string>) => {
			await Promise.all(
				transaction.mutations.map((m) =>
					graphql(UPDATE_TASK, { slug, id: String(m.key), patch: m.changes }),
				),
			);
			// the server fills in what follows from the change (completedAt, a repeat's next task)
			await queryClient.invalidateQueries({ queryKey: ["Tasks", owner, slug] });
			await tasks.utils.refetch();
		},
	});
	const projects = of("projects", (d) => ws(d)?.projects ?? []);
	const members = of("members", (d) => ws(d)?.members ?? []);
	// the workspace row itself (its id and my role), kept as a one-row collection
	const info = of("info", (d) => {
		const w = ws(d);
		return w ? [{ id: w.id, role: w.role }] : [];
	});
	return {
		tasks,
		projects,
		members,
		info,
		all: [tasks, projects, members, info],
	};
}

const built = new Map<string, ReturnType<typeof build>>();

export function workspaceData(owner: string, slug: string) {
	const key = `${owner}:${slug}`;
	let c = built.get(key);
	if (!c) {
		c = build(owner, slug);
		built.set(key, c);
	}
	return c;
}

/** Fetches every workspace's data again (pull to refresh, or a change Zad made). */
export async function reloadWorkspaceData(c?: ReturnType<typeof build>) {
	const sets = c ? [c] : [...built.values()];
	await queryClient.invalidateQueries({
		queryKey: ["Tasks"],
		refetchType: "none",
	});
	await Promise.all(sets.flatMap((s) => s.all.map((x) => x.utils.refetch())));
}

/** Signing out or in as someone else: drop what's loaded for anyone but this account. */
export function keepDataOf(owner: string | null) {
	for (const [key, c] of built) {
		if (key.startsWith(`${owner}:`)) continue;
		built.delete(key);
		for (const x of c.all) void x.cleanup();
	}
	queryClient.removeQueries({
		predicate: (q) => q.queryKey[1] !== owner,
	});
}
