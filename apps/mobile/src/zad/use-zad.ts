import { ChatClient, fetchServerSentEvents } from "@tanstack/ai-client";
import { fetch as expoFetch } from "expo/fetch";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Platform } from "react-native";
import { APPROVAL_TOOLS } from "@zadaci/shared/lib/ai/approval-tools";
import { authClient } from "@/lib/auth";
import { SITE_URL } from "@/lib/config";

/**
 * Zad's chat for one workspace, as the website's useChat (components/ai/assistant-chat.tsx): the
 * same /api/chat, the conversation kept on the server and loaded back, and approvals for deletes
 * and bulk changes. Expo's fetch streams the answer as it's written; the session cookie rides
 * along as it does for every other request.
 */
export function useZad({
	slug,
	threadId,
	onFinish,
	onError,
}: {
	slug: string;
	threadId: string;
	onFinish: () => void;
	onError: () => void;
}) {
	const [client] = useState(
		() =>
			new ChatClient({
				connection: fetchServerSentEvents(`${SITE_URL}/api/chat`, async () => ({
					headers: { cookie: await authClient.getCookie() },
					credentials: "omit",
					// the browser preview has a streaming fetch of its own
					...(Platform.OS !== "web" && {
						fetchClient: expoFetch as unknown as typeof fetch,
					}),
				})),
				threadId,
				persistence: true,
				forwardedProps: { slug },
				tools: APPROVAL_TOOLS,
				onFinish,
				onError,
			}),
	);
	const snap = useSyncExternalStore(
		(listener) => client.subscribeSnapshot(listener),
		() => client.getSnapshot(),
	);
	useEffect(() => {
		client.attach();
		return () => client.detach();
	}, [client]);
	return {
		messages: snap.messages,
		isLoading: snap.isLoading,
		error: snap.error,
		interrupts: snap.interruptState.interrupts,
		resuming: snap.interruptState.resuming,
		send: (text: string) => client.sendMessage(text),
		reload: () => client.reload(),
		stop: () => client.stop(),
	};
}
