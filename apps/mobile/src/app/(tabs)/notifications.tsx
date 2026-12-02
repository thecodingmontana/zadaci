import { Button } from "heroui-native";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import {
	MARK_ALL_NOTIFICATIONS_READ,
	NOTIFICATIONS,
	type NotificationItem,
	SET_NOTIFICATION_READ,
} from "@zadaci/shared/graphql/operations";
import { toast } from "@zadaci/shared/lib/toast";
import { graphql } from "@/lib/api";
import { useQuery } from "@/lib/query";
import { openOnWebsite } from "@/lib/website";
import { useWorkspace } from "@/lib/workspaces";
import {
	Avatar,
	Empty,
	LoadingCards,
	Segments,
	TabScreen,
} from "@/workspace/parts";

const ago = (iso: string) => {
	const m = Math.round((Date.now() - Date.parse(iso)) / 60_000);
	if (m < 1) return "now";
	if (m < 60) return `${m}m`;
	const h = Math.round(m / 60);
	if (h < 24) return `${h}h`;
	return `${Math.round(h / 24)}d`;
};

/** What happened to your work, as the website's Notifications: unread first to deal with. */
export default function Notifications() {
	const slug = useWorkspace();
	const [only, setOnly] = useState<"unread" | "all">("unread");
	const q = useQuery(
		NOTIFICATIONS,
		slug ? { slug, unread: only === "unread" } : null,
	);
	const ws = q.data?.workspace;

	async function read(n: NotificationItem) {
		if (!slug) return;
		if (!n.read)
			await graphql(SET_NOTIFICATION_READ, { slug, id: n.id, read: true })
				.then(() => q.reload())
				.catch(() => {});
		// shortcut: the task or chat opens on the website until the app has those screens
		if (n.taskId) openOnWebsite(`/w/${slug}/notifications?task=${n.taskId}`);
		else if (n.chatChannelId)
			openOnWebsite(`/w/${slug}/chat?c=${n.chatChannelId}`);
	}
	async function readAll() {
		if (!slug) return;
		try {
			await graphql(MARK_ALL_NOTIFICATIONS_READ, { slug });
			await q.reload();
			toast.success("All caught up");
		} catch (e) {
			toast.error("Couldn't mark them read", { desc: (e as Error).message });
		}
	}

	return (
		<TabScreen
			title="Notifications"
			subtitle={ws ? `${ws.unreadNotifications} unread` : undefined}
			refreshing={q.refreshing}
			onRefresh={q.refresh}
		>
			<Segments
				value={only}
				onChange={setOnly}
				items={[
					{ key: "unread", label: "Unread", count: ws?.unreadNotifications },
					{ key: "all", label: "All" },
				]}
			/>
			{!ws ? (
				q.error ? (
					<Text className="font-normal text-sm text-danger">{q.error}</Text>
				) : (
					<LoadingCards />
				)
			) : (
				<View className="overflow-hidden rounded-2xl border border-border bg-surface">
					{ws.unreadNotifications > 0 && (
						<View className="flex-row justify-end px-2 py-1">
							<Button variant="ghost" size="sm" onPress={readAll}>
								<Button.Label>Mark all read</Button.Label>
							</Button>
						</View>
					)}
					<View style={{ marginTop: ws.unreadNotifications > 0 ? 0 : -1 }}>
						{ws.notifications.length ? (
							ws.notifications.map((n) => (
								<Pressable
									key={n.id}
									accessibilityRole="button"
									onPress={() => read(n)}
									className="flex-row gap-3 border-t border-border px-4 py-3"
								>
									<Avatar name={n.actor?.name ?? "Z"} image={n.actor?.image} />
									<View className="min-w-0 flex-1 gap-0.5">
										<Text
											className={`text-sm leading-5 text-foreground ${n.read ? "font-normal" : "font-semibold"}`}
										>
											{n.text}
										</Text>
										{(n.taskTitle || n.snippet) && (
											<Text
												numberOfLines={2}
												className="font-normal text-xs text-muted"
											>
												{n.snippet ?? n.taskTitle}
											</Text>
										)}
										<Text className="font-normal text-xs text-muted">
											{[n.projectTitle, ago(n.createdAt)]
												.filter(Boolean)
												.join(" · ")}
										</Text>
									</View>
									{!n.read && (
										<View className="mt-1.5 size-2 rounded-full bg-accent" />
									)}
								</Pressable>
							))
						) : (
							<Empty
								icon="solar:bell-linear"
								title={
									only === "unread" ? "You're all caught up" : "Nothing yet"
								}
								hint="Mentions, assignments and replies show here."
							/>
						)}
					</View>
				</View>
			)}
		</TabScreen>
	);
}
