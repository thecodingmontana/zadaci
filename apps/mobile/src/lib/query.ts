import { eq, useLiveQuery } from "@tanstack/react-db";
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { graphql, OFFLINE } from "./api";
import { flushOutbox, queueIfOffline } from "./outbox";
import { answersOf, type AnswerEdit, reloadWorkspaceData } from "./db";
import { useOwner } from "./use-data";

// A screen's query on the data layer (lib/db.ts): its answer is kept on the phone, so the screen
// opens with it at once (offline too) while it reloads, and edits to it show before the server
// has them, put back by themselves if it refuses.

type Operation<Result, Variables> = Parameters<
	typeof graphql<Result, Variables>
>[0];

// every mounted query's loader, so a change made elsewhere (Zad) can refresh what's on screen
const mounted = new Set<() => Promise<void>>();

/** Reloads every query on screen, as Apollo's refetchQueries({ include: "active" }). */
export const reloadActiveQueries = () =>
	Promise.all(
		[...mounted].map((load) => load()).concat(reloadWorkspaceData()),
	).then(() => {});

/** The server's answer, after the edits made offline reach it (so it already has them). */
const fresh = <Result, Variables>(
	owner: string,
	operation: Operation<Result, Variables>,
	variables: Variables,
) =>
	flushOutbox(owner).then(
		() => graphql(operation, variables),
		() => graphql(operation, variables),
	);

// shortcut: keeps the 300 latest answers (each task or search opened is one), drops the oldest
const KEEP = 300;

/** Saves an answer for an account, replacing the last one for that query. */
async function save(owner: string, id: string, data: unknown) {
	const c = answersOf(owner);
	await c.preload();
	const at = Date.now();
	const tx = c.has(id)
		? c.update(id, (d) => {
				d.data = data;
				d.at = at;
			})
		: c.insert({ id, data, at });
	await tx.when("settled").catch(() => {});
	if (c.size > KEEP + 50) {
		const old = [...c.values()]
			.sort((a, b) => a.at - b.at)
			.slice(0, c.size - KEEP)
			.map((a) => a.id);
		c.delete(old);
	}
}

/** Changes a saved answer at once while `send` runs; puts it back (and rejects) if that fails. */
async function editAnswer(
	owner: string | null,
	id: string,
	send: () => Promise<unknown>,
	edit?: (draft: unknown) => void,
) {
	const c = owner ? answersOf(owner) : null;
	// no connection: the edit is kept for later and stays on screen (saved with the answer)
	const run = () =>
		send().catch(async (error) => {
			if (!(await queueIfOffline(owner, error))) throw error;
		});
	if (!c || !c.has(id) || !edit) {
		await run();
		return;
	}
	const meta: AnswerEdit = { run };
	await c
		.update(id, { metadata: meta }, (d) => {
			edit(d.data);
		})
		.when("settled");
}

const keyOf = (operation: Operation<unknown, unknown>, variables: unknown) =>
	`${operation.loc?.source.body ?? ""}\n${JSON.stringify(variables)}`;

/**
 * A query asked from outside a screen (a page's live cards): the saved answer at once when there
 * is one, the server's otherwise; either way the server's answer is saved for next time.
 */
export async function loadQuery<Result, Variables>(
	owner: string,
	operation: Operation<Result, Variables>,
	variables: Variables,
): Promise<Result> {
	const c = answersOf(owner);
	await c.preload();
	const id = keyOf(operation as Operation<unknown, unknown>, variables);
	const asked = fresh(owner, operation, variables).then(async (data) => {
		await save(owner, id, data);
		return data;
	});
	const saved = c.get(id)?.data as Result | undefined;
	if (saved === undefined) return asked;
	asked.catch(() => {});
	return saved;
}

/**
 * One of the website's queries for a screen: shows the saved answer at once, loads when the screen
 * comes into view (and again each time it comes back, so changes made elsewhere show). `variables`
 * null waits (e.g. no workspace yet).
 */
export function useQuery<Result, Variables>(
	operation: Operation<Result, Variables>,
	variables: Variables | null,
) {
	const owner = useOwner();
	const id = keyOf(operation as Operation<unknown, unknown>, variables);
	const c = owner && variables !== null ? answersOf(owner) : null;
	const live = useLiveQuery({
		query: (q) =>
			c ? q.from({ a: c }).where(({ a }) => eq(a.id, id)) : undefined,
	});
	const data = (live.data?.[0]?.data ?? undefined) as Result | undefined;
	const [failed, setFailed] = useState<{ id: string; error: string } | null>(
		null,
	);
	const error = failed?.id === id ? failed.error : null;
	const [refreshing, setRefreshing] = useState(false);
	const latest = useRef(0);

	const load = useCallback(async () => {
		if (!owner || variables === null) return;
		const run = ++latest.current;
		try {
			const result = await fresh(owner, operation, variables);
			if (run !== latest.current) return;
			await save(owner, id, result);
			setFailed(null);
		} catch (e) {
			const message = (e as Error).message;
			// offline with a saved answer: the screen shows it, not an error
			if (run === latest.current)
				setFailed(
					message === OFFLINE && c?.has(id) ? null : { id, error: message },
				);
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps -- `id` stands for the operation and variables
	}, [owner, id]);

	useFocusEffect(
		useCallback(() => {
			void load();
		}, [load]),
	);
	useEffect(() => {
		mounted.add(load);
		return () => {
			mounted.delete(load);
		};
	}, [load]);

	/** Pull to refresh. */
	const refresh = useCallback(async () => {
		setRefreshing(true);
		await load();
		setRefreshing(false);
	}, [load]);

	/**
	 * An edit: `edit` changes the answer on screen at once, `send` tells the server. Settles when
	 * the server has it (then reloads, for what the server worked out); if the server refuses, the
	 * answer is put back and the promise rejects, for the caller's toast.
	 */
	const change = useCallback(
		async (send: () => Promise<unknown>, edit?: (draft: Result) => void) => {
			await editAnswer(owner, id, send, edit as (d: unknown) => void);
			await load();
		},
		[owner, id, load],
	);

	return { data, error, refreshing, refresh, reload: load, change };
}

/**
 * Edits for a query another component shows (the same operation and variables): for parts of a
 * screen that only get its data. Each settles once the server has it and the answer is fetched
 * again; it rejects, with the edit put back, if the server refuses.
 */
export function useEdit<Result, Variables>(
	operation: Operation<Result, Variables>,
	variables: Variables,
) {
	const owner = useOwner();
	const id = keyOf(operation as Operation<unknown, unknown>, variables);
	return useCallback(
		async (send: () => Promise<unknown>, edit?: (draft: Result) => void) => {
			await editAnswer(owner, id, send, edit as (d: unknown) => void);
			if (!owner) return;
			const answer = await fresh(owner, operation, variables).catch(() => null);
			if (answer) await save(owner, id, answer);
		},
		// eslint-disable-next-line react-hooks/exhaustive-deps -- `id` stands for the operation and variables
		[owner, id],
	);
}

// when each shared query was last asked, so many rows asking it make one request
const askedAt = new Map<string, number>();

/**
 * A query that parts drawn many times read (a list's rows, each picker): the saved answer, asked
 * of the server at most once a minute however many are on screen. `variables` null waits.
 */
export function useSharedQuery<Result, Variables>(
	operation: Operation<Result, Variables>,
	variables: Variables | null,
) {
	const owner = useOwner();
	const id = keyOf(operation as Operation<unknown, unknown>, variables);
	const c = owner && variables !== null ? answersOf(owner) : null;
	const live = useLiveQuery({
		query: (q) =>
			c ? q.from({ a: c }).where(({ a }) => eq(a.id, id)) : undefined,
	});
	const reload = useCallback(async () => {
		if (!owner || variables === null) return;
		askedAt.set(`${owner}\n${id}`, Date.now());
		const answer = await fresh(owner, operation, variables).catch(() => null);
		if (answer) await save(owner, id, answer);
		// eslint-disable-next-line react-hooks/exhaustive-deps -- `id` stands for the operation and variables
	}, [owner, id]);
	useEffect(() => {
		if (Date.now() - (askedAt.get(`${owner}\n${id}`) ?? 0) > 60_000)
			void reload();
	}, [owner, id, reload]);
	return {
		data: (live.data?.[0]?.data ?? undefined) as Result | undefined,
		reload,
	};
}
