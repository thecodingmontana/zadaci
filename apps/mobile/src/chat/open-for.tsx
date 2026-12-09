import { router } from "expo-router";
import { useState } from "react";
import {
	type ChatChannel,
	OPEN_CHAT_FOR,
} from "@zadaci/shared/graphql/chat-operations";
import { toast } from "@zadaci/shared/lib/toast";
import { graphql } from "@/lib/api";
import { useOwner } from "@/lib/use-data";
import { ConfirmModal } from "@/settings/confirm";
import { chatData } from "./data";

// A project's or task's own chat, as the website's chat panel (components/chat/chat-dock.tsx):
// its own chat opens (or one someone linked to it); with none yet, "Start chat" makes it.

type Target = { kind: "project" | "task"; id: string; title: string };

export function useChatFor(slug: string | null) {
	const owner = useOwner();
	const [asking, setAsking] = useState<Target | null>(null);
	const go = (id: string) =>
		router.push({ pathname: "/chat/[id]", params: { id } });

	const open = (t: Target) => {
		if (!owner || !slug) return;
		const channels: ChatChannel[] = chatData(owner, slug).channels.toArray;
		const about = (c: ChatChannel) =>
			c.link?.kind === t.kind && c.link.id === t.id;
		const found =
			channels.find((c) => c.followsProject && about(c)) ??
			channels.find(about);
		if (found) go(found.id);
		else setAsking(t);
	};

	const modal = asking && (
		<ConfirmModal
			open
			onOpenChange={(o) => !o && setAsking(null)}
			title={`No chat for this ${asking.kind} yet`}
			body={`Start one to talk about ${asking.title} with everyone who can see the ${asking.kind === "task" ? "task's project" : "project"}.`}
			ok="Start chat"
			onConfirm={async () => {
				if (!owner || !slug) return;
				try {
					const { openChatFor } = await graphql(OPEN_CHAT_FOR, {
						slug,
						kind: asking.kind,
						id: asking.id,
					});
					setAsking(null);
					void chatData(owner, slug)
						.reload()
						.catch(() => {});
					go(openChatFor.id);
				} catch (e) {
					toast.error("Couldn't start the chat", {
						desc: (e as Error).message,
					});
				}
			}}
		/>
	);
	return { open, modal };
}
