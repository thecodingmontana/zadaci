import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { graphql } from "./api";
import { reloadWorkspaceData } from "./db";

// The last answer to each query, so a screen opened again shows it at once while it reloads.
const cache = new Map<string, unknown>();

// bumped on sign-out, so an answer still on its way for the last account is dropped
let generation = 0;

// every mounted query's loader, so a change made elsewhere (Zad) can refresh what's on screen
const mounted = new Set<() => Promise<void>>();

/** Reloads every query on screen, as Apollo's refetchQueries({ include: "active" }). */
export const reloadActiveQueries = () =>
	Promise.all(
		[...mounted].map((load) => load()).concat(reloadWorkspaceData()),
	).then(() => {});

/** Signing out: the next account must never see this one's data. */
export const clearQueryCache = () => {
	generation++;
	cache.clear();
};

/**
 * One of the website's queries for a screen: loads when the screen comes into view (and again each
 * time it comes back, so changes made elsewhere show), keeping what it had while it reloads.
 * `variables` null waits (e.g. no workspace yet).
 */
export function useQuery<Result, Variables>(
	operation: Parameters<typeof graphql<Result, Variables>>[0],
	variables: Variables | null,
) {
	const key = JSON.stringify(variables);
	const id = `${operation.loc?.source.body}\n${key}`;
	// what's shown belongs to one query and its variables: another workspace (a switch) starts
	// from its own cached answer, never the last one's
	const fresh = () => ({
		id,
		data: cache.get(id) as Result | undefined,
		error: null as string | null,
	});
	const [shown, setShown] = useState(fresh);
	if (shown.id !== id) setShown(fresh());
	const { data, error } = shown.id === id ? shown : fresh();
	const [refreshing, setRefreshing] = useState(false);
	const latest = useRef(0);

	const load = useCallback(async () => {
		if (variables === null) return;
		const run = ++latest.current;
		const gen = generation;
		try {
			const result = await graphql(operation, variables);
			if (run !== latest.current || gen !== generation) return;
			cache.set(id, result);
			setShown({ id, data: result, error: null });
		} catch (e) {
			if (run === latest.current && gen === generation)
				setShown((s) => ({ ...s, id, error: (e as Error).message }));
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps -- `key` stands for `variables`
	}, [operation, key, id]);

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

	return { data, error, refreshing, refresh, reload: load };
}
