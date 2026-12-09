import { Redirect, useLocalSearchParams } from "expo-router";
import { Button, Spinner, useThemeColor } from "heroui-native";
import { useState } from "react";
import { Text, View } from "react-native";
import {
	type ChatChannel,
	OPEN_CHAT_FOR,
} from "@zadaci/shared/graphql/chat-operations";
import { toast } from "@zadaci/shared/lib/toast";
import { chatData } from "@/chat/data";
import { Icon } from "@/icons";
import { graphql } from "@/lib/api";
import { useOwner, useRows } from "@/lib/use-data";
import { useWorkspace } from "@/lib/workspaces";
import { SkeletonRows } from "@/workspace/parts";
import { Page } from "@/workspace/shell";

// A project's or task's own chat, as the website's chat panel (components/chat/chat-dock.tsx):
// its own chat (or one someone linked to it) opens; with none yet, this page starts it.

export default function ChatAbout() {
	const p = useLocalSearchParams<{
		kind: "project" | "task";
		id: string;
		title: string;
	}>();
	const slug = useWorkspace();
	const owner = useOwner();
	const accent = useThemeColor("accent");
	const onAccent = useThemeColor("accent-foreground");
	const chats = owner && slug ? chatData(owner, slug) : null;
	const { rows } = useRows(chats?.channels);
	const [started, setStarted] = useState<string | null>(null);
	const [starting, setStarting] = useState(false);

	const about = (c: ChatChannel) =>
		c.link?.kind === p.kind && c.link.id === p.id;
	const id =
		started ??
		(rows?.find((c) => c.followsProject && about(c)) ?? rows?.find(about))?.id;
	if (id) return <Redirect href={{ pathname: "/chat/[id]", params: { id } }} />;

	const start = async () => {
		if (!owner || !slug) return;
		setStarting(true);
		try {
			const { openChatFor } = await graphql(OPEN_CHAT_FOR, {
				slug,
				kind: p.kind,
				id: p.id,
			});
			void chats?.reload().catch(() => {});
			setStarted(openChatFor.id);
		} catch (e) {
			toast.error("Couldn't start the chat", { desc: (e as Error).message });
			setStarting(false);
		}
	};

	return (
		<Page back title={p.title}>
			{!rows ? (
				<SkeletonRows rows={3} />
			) : (
				<View className="items-center gap-2 px-4 pt-16">
					<View className="mb-2 size-14 items-center justify-center rounded-2xl bg-accent/15">
						<Icon
							name="solar:chat-round-dots-linear"
							size={28}
							color={accent}
						/>
					</View>
					<Text className="text-center font-semibold text-lg text-foreground">
						No chat for this {p.kind} yet
					</Text>
					<Text className="mb-3 text-center font-normal text-sm leading-5 text-muted">
						Start one to talk about {p.title} with everyone who can see the{" "}
						{p.kind === "task" ? "task's project" : "project"}.
					</Text>
					<Button size="lg" onPress={start} isDisabled={starting}>
						{starting ? (
							<Spinner color={onAccent} />
						) : (
							<>
								<Icon name="hugeicons:plus-sign" size={16} color={onAccent} />
								<Button.Label>Start the chat</Button.Label>
							</>
						)}
					</Button>
				</View>
			)}
		</Page>
	);
}
