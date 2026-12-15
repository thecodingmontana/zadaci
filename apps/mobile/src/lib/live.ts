import { useEffect } from "react";
import { AppState } from "react-native";
import { REALTIME_CONFIG, SHELL } from "@zadaci/shared/graphql/operations";
import { TAB_ID } from "@zadaci/shared/lib/tab";
import { graphql } from "./api";
import { authClient } from "./auth";
import { SITE_URL } from "./config";
import { queryClient } from "./db";
import { reloadActiveQueries, useQuery } from "./query";
import { spaced } from "./spaced";
import { useOwner } from "./use-data";
import { chatData } from "@/chat/data";

// Live updates, as on the website (components/shell/live-updates.tsx): after anything changes in
// the workspace (a teammate, the website, Zad) the server says so on its Supabase Realtime channel,
// and the phone refreshes what's on screen and its saved lists. The message carries no data.

export const realtimeConfig = () =>
	queryClient.fetchQuery({
		queryKey: ["realtime-config"],
		queryFn: () => graphql(REALTIME_CONFIG),
		staleTime: Number.POSITIVE_INFINITY,
	});

/** The short-lived signed-in token private channels need, fetched again as it runs out. */
export async function realtimeToken() {
	const res = await fetch(`${SITE_URL}/api/auth/token`, {
		headers: { cookie: await authClient.getCookie() },
		credentials: "omit",
	}).catch(() => null);
	if (!res?.ok) return null;
	return ((await res.json()) as { token?: string }).token ?? null;
}

/** Keeps the workspace's screens and saved lists current while the app is open. */
export function useLiveUpdates(slug: string | null) {
	const owner = useOwner();
	const workspaceId = useQuery(SHELL, slug ? { slug } : null).data?.workspace
		?.id;
	useEffect(() => {
		if (!workspaceId) return;
		let stop: (() => void) | undefined;
		let gone = false;
		void (async () => {
			const live = (await realtimeConfig().catch(() => null))?.realtime;
			if (!live || gone) return;
			const { RealtimeClient } = await import("@supabase/realtime-js");
			const realtime = new RealtimeClient(`${live.url}/realtime/v1`, {
				params: { apikey: live.anonKey },
				...(live.private && { accessToken: realtimeToken }),
			});
			// the token before the join, or Supabase refuses the private channel
			if (live.private) await realtime.setAuth();
			if (gone) return realtime.disconnect();
			const refresh = spaced(
				() => reloadActiveQueries().catch(() => {}),
				() => AppState.currentState === "active",
			);
			// a message somewhere: just the conversation list (its unread counts), not every screen
			const refreshChats = spaced(
				() => (owner ? chatData(owner, slug as string).reload() : undefined),
				() => AppState.currentState === "active",
			);
			const sub = AppState.addEventListener("change", (state) => {
				if (state !== "active") return;
				refresh.shown();
				refreshChats.shown();
			});
			let connected = false;
			const channel = realtime
				.channel(`ws:${workspaceId}`, { config: { private: live.private } })
				.on("broadcast", { event: "changed" }, (message) => {
					// this phone made the change, so it already shows it
					if (message.payload?.from !== TAB_ID) refresh();
				})
				.on("broadcast", { event: "chat" }, (message) => {
					if (message.payload?.from !== TAB_ID) refreshChats();
				})
				// back after the connection dropped: catch up once
				.subscribe((status) => {
					if (status !== "SUBSCRIBED") return;
					if (connected) refresh();
					connected = true;
				});
			stop = () => {
				refresh.cancel();
				refreshChats.cancel();
				sub.remove();
				void realtime.removeChannel(channel);
				realtime.disconnect();
			};
		})();
		return () => {
			gone = true;
			stop?.();
		};
	}, [workspaceId, owner, slug]);
}
