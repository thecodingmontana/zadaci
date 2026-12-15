import {
	type Collection,
	useLiveQuery,
	type WithVirtualProps,
} from "@tanstack/react-db";
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { authClient } from "./auth";

/** Whose data the phone shows: the signed-in account. */
export const useOwner = () => authClient.useSession().data?.user.id ?? null;

/**
 * A collection's rows, live: undefined until they're there (from the server, or the phone's saved
 * copy), so a skeleton shows meanwhile.
 */
export function useRows<T extends object>(
	// biome-ignore lint/suspicious/noExplicitAny: any key and utils
	c: Collection<T, any, any> | null | undefined,
) {
	const r = useLiveQuery({ query: (q) => (c ? q.from({ r: c }) : undefined) });
	return {
		// the saved rows show while the server is still being asked (offline: until it answers)
		rows:
			r.isReady || r.data?.length
				? (r.data as WithVirtualProps<T>[])
				: undefined,
		failed: r.isLoadingError,
	};
}

/** Fetching a set again: when its screen comes back into view, and on pull to refresh. */
export function useReload(set: { reload: () => Promise<void> } | null) {
	const [refreshing, setRefreshing] = useState(false);
	const reload = useCallback(
		() => (set ? set.reload() : Promise.resolve()),
		[set],
	);
	useFocusEffect(
		useCallback(() => {
			void reload().catch(() => {});
		}, [reload]),
	);
	const refresh = useCallback(async () => {
		setRefreshing(true);
		await reload().catch(() => {});
		setRefreshing(false);
	}, [reload]);
	return { refreshing, refresh, reload };
}
