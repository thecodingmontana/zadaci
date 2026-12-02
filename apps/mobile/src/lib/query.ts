import { useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { graphql } from "./api";

/**
 * One of the website's queries for a screen: loads when the screen comes into view (and again each
 * time it comes back, so changes made elsewhere show), keeping what it had while it reloads.
 * `variables` null waits (e.g. no workspace yet).
 */
export function useQuery<Result, Variables>(
	operation: Parameters<typeof graphql<Result, Variables>>[0],
	variables: Variables | null,
) {
	const [data, setData] = useState<Result>();
	const [error, setError] = useState<string | null>(null);
	const [refreshing, setRefreshing] = useState(false);
	const key = JSON.stringify(variables);
	const latest = useRef(0);

	const load = useCallback(async () => {
		if (variables === null) return;
		const run = ++latest.current;
		try {
			const result = await graphql(operation, variables);
			if (run !== latest.current) return;
			setData(result);
			setError(null);
		} catch (e) {
			if (run === latest.current) setError((e as Error).message);
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps -- `key` stands for `variables`
	}, [operation, key]);

	useFocusEffect(
		useCallback(() => {
			void load();
		}, [load]),
	);

	/** Pull to refresh. */
	const refresh = useCallback(async () => {
		setRefreshing(true);
		await load();
		setRefreshing(false);
	}, [load]);

	return { data, error, refreshing, refresh, reload: load };
}
