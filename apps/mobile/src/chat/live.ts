import { useEffect, useRef, useState } from "react";
import { REALTIME_CONFIG } from "@zadaci/shared/graphql/operations";
import { graphql } from "@/lib/api";
import { authClient } from "@/lib/auth";
import { SITE_URL } from "@/lib/config";
import { queryClient } from "@/lib/db";

// A conversation, live, as on the website (components/chat/chat-view.tsx): its private Supabase
// Realtime channel says when there's a new message (or reply), and who is typing.

/** "typing…" fades this long after the last keystroke. */
const TYPING_MS = 4000;

const config = () =>
	queryClient.fetchQuery({
		queryKey: ["realtime-config"],
		queryFn: () => graphql(REALTIME_CONFIG),
		staleTime: Number.POSITIVE_INFINITY,
	});

/** The short-lived signed-in token private channels need, fetched again as it runs out. */
async function token() {
	const res = await fetch(`${SITE_URL}/api/auth/token`, {
		headers: { cookie: await authClient.getCookie() },
		credentials: "omit",
	}).catch(() => null);
	if (!res?.ok) return null;
	return ((await res.json()) as { token?: string }).token ?? null;
}

/**
 * Joins a conversation's channel while it's open: `onMessage` when one arrives; returns who's
 * typing (by name) and `typing()` to say you are.
 */
export function useChatRoom(
	channelId: string,
	me: { id: string; name: string } | undefined,
	onMessage: () => void,
) {
	const [typing, setTyping] = useState<Record<string, number>>({});
	const say = useRef<(event: string, payload: object) => void>(() => {});
	const latest = useRef(onMessage);
	latest.current = onMessage;
	const meId = me?.id;

	useEffect(() => {
		let stop: (() => void) | undefined;
		let gone = false;
		void (async () => {
			const live = (await config().catch(() => null))?.realtime;
			if (!live || gone) return;
			const { RealtimeClient } = await import("@supabase/realtime-js");
			const realtime = new RealtimeClient(`${live.url}/realtime/v1`, {
				params: { apikey: live.anonKey },
				...(live.private && { accessToken: token }),
			});
			// the token before the join, or Supabase refuses the private channel
			if (live.private) await realtime.setAuth();
			if (gone) return realtime.disconnect();
			const room = realtime
				.channel(`chat:${channelId}`, { config: { private: live.private } })
				.on("broadcast", { event: "message" }, () => latest.current())
				.on("broadcast", { event: "typing" }, (m) => {
					const name = String(m.payload?.name ?? "");
					// by id, not name: two people can share a name
					if (name && m.payload?.id !== meId)
						setTyping((t) => ({ ...t, [name]: Date.now() }));
				})
				.subscribe();
			say.current = (event, payload) =>
				void room.send({ type: "broadcast", event, payload });
			stop = () => {
				void realtime.removeChannel(room);
				realtime.disconnect();
			};
		})();
		return () => {
			gone = true;
			stop?.();
		};
	}, [channelId, meId]);

	// names drop off a few seconds after their last keystroke
	useEffect(() => {
		if (!Object.keys(typing).length) return;
		const id = setInterval(
			() =>
				setTyping((t) =>
					Object.fromEntries(
						Object.entries(t).filter(([, at]) => Date.now() - at < TYPING_MS),
					),
				),
			1000,
		);
		return () => clearInterval(id);
	}, [typing]);

	// at most every few seconds, so a fast typist isn't a flood
	const lastSaid = useRef(0);
	const imTyping = () => {
		if (!me || Date.now() - lastSaid.current < 2500) return;
		lastSaid.current = Date.now();
		say.current("typing", { name: me.name, id: me.id });
	};
	return { typers: Object.keys(typing), imTyping };
}
