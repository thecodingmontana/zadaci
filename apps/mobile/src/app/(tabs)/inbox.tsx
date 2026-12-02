import { Switch, useThemeColor } from "heroui-native";
import { useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import {
	MARK_ALL_NOTIFICATIONS_READ,
	NOTIFICATIONS,
	type NotificationItem,
	SET_NOTIFICATION_READ,
} from "@zadaci/shared/graphql/operations";
import { ago } from "@zadaci/shared/lib/time";
import { toast } from "@zadaci/shared/lib/toast";
import { Icon, type IconName } from "@/icons";
import { graphql } from "@/lib/api";
import { useQuery } from "@/lib/query";
import { openOnWebsite } from "@/lib/website";
import { useWorkspace } from "@/lib/workspaces";
import { NotificationIcon, NotificationText } from "@/workspace/notifications";
import { Empty, LoadingCards, projectColor } from "@/workspace/parts";
import { Page } from "@/workspace/shell";
import { useQ } from "@/workspace/task-bits";

// The website's Inbox (routes/_authed/w/$slug/inbox.tsx): categories, an Unread switch, and the
// notifications; on a phone the website shows the list first, as here.

const CATS = [
	["all", "All"],
	["mention", "Mentions"],
	["assign", "Assignments"],
	["comment", "Comments"],
	["update", "Updates"],
] as const;
type Cat = (typeof CATS)[number][0];
const TYPE_ICON: Record<string, IconName> = {
	mention: "solar:mention-circle-linear",
	assign: "solar:user-plus-linear",
	comment: "solar:chat-round-line-linear",
	update: "solar:refresh-linear",
};

export default function Inbox() {
	const slug = useWorkspace();
	const q = useQ();
	const accent = useThemeColor("accent");
	const [cat, setCat] = useState<Cat>("all");
	const [unread, setUnread] = useState(false);
	const n = useQuery(NOTIFICATIONS, slug ? { slug, unread: false } : null);
	const all = n.data?.workspace?.notifications ?? [];
	const count = (k: Cat) =>
		all.filter((x) => (k === "all" || x.type === k) && !x.read).length;
	const shown = all.filter(
		(x) => (cat === "all" || x.type === cat) && (!unread || !x.read),
	);

	const markAll = () =>
		slug &&
		toast
			.promise(
				graphql(MARK_ALL_NOTIFICATIONS_READ, { slug }).then(() => n.reload()),
				{
					loading: "Marking all as read…",
					success: "You're all caught up.",
					error: "Couldn't mark them as read",
				},
			)
			.catch(() => {});
	const toggleRead = (x: NotificationItem) =>
		slug &&
		toast
			.promise(
				graphql(SET_NOTIFICATION_READ, { slug, id: x.id, read: !x.read }).then(
					() => n.reload(),
				),
				{
					loading: x.read ? "Marking as unread…" : "Marking as read…",
					success: x.read ? "Marked as unread" : "Marked as read",
					error: "Couldn't update the notification",
				},
			)
			.catch(() => {});
	// opening one marks it read quietly; only failures speak up
	const select = (x: NotificationItem) => {
		if (slug && !x.read)
			graphql(SET_NOTIFICATION_READ, { slug, id: x.id, read: true })
				.then(() => n.reload())
				.catch((e: Error) =>
					toast.error("Couldn't update the notification", { desc: e.message }),
				);
		// shortcut: the conversation opens on the website until the app has the task screen
		openOnWebsite(`/w/${slug}/inbox?sel=${x.id}`);
	};

	return (
		<Page title="Inbox" flush refreshing={n.refreshing} onRefresh={n.refresh}>
			<View className="flex-row items-center gap-2 px-4 pt-[18px]">
				<Text
					className="flex-1 font-semibold text-[22px] text-foreground"
					style={{ letterSpacing: -0.3 }}
				>
					Inbox
				</Text>
				<Switch isSelected={unread} onSelectedChange={setUnread} />
				<Text
					className="font-normal text-sm"
					style={{ color: q.text2 }}
					onPress={() => setUnread(!unread)}
				>
					Unread
				</Text>
				<Pressable
					accessibilityRole="button"
					accessibilityLabel="Mark all as read"
					disabled={!count("all")}
					onPress={markAll}
					className="size-8 items-center justify-center"
					style={!count("all") ? { opacity: 0.4 } : undefined}
				>
					<Icon name="solar:check-read-linear" size={16} color={q.text2} />
				</Pressable>
			</View>
			<ScrollView
				horizontal
				showsHorizontalScrollIndicator={false}
				className="mt-3 border-b border-border"
				contentContainerClassName="gap-5 px-4"
			>
				{CATS.map(([k, label]) => {
					const on = cat === k;
					return (
						<Pressable
							key={k}
							accessibilityRole="tab"
							accessibilityState={{ selected: on }}
							onPress={() => setCat(k)}
							className="h-10 flex-row items-center gap-1.5"
							style={{
								borderBottomWidth: 2,
								borderBottomColor: on ? undefined : "transparent",
							}}
						>
							<Text
								className={`font-medium text-[15px] ${on ? "text-foreground" : ""}`}
								style={on ? undefined : { color: q.text2 }}
							>
								{label}
							</Text>
							{count(k) > 0 && (
								<Text
									className="font-normal text-xs"
									style={{ color: q.text3 }}
								>
									{count(k)}
								</Text>
							)}
							{on && (
								<View className="absolute inset-x-0 -bottom-0.5 h-0.5 bg-foreground" />
							)}
						</Pressable>
					);
				})}
			</ScrollView>
			{!n.data ? (
				<View className="p-4">
					{n.error ? (
						<Text className="font-normal text-sm text-danger">{n.error}</Text>
					) : (
						<LoadingCards />
					)}
				</View>
			) : shown.length ? (
				shown.map((x) => (
					<Pressable
						key={x.id}
						accessibilityRole="button"
						onPress={() => select(x)}
						className="flex-row items-start gap-2.5 border-b px-4 py-3"
						style={{ borderColor: q.divider }}
					>
						{!x.read && (
							<View
								accessibilityLabel="Unread"
								className="absolute size-1.5 rounded-full"
								style={{ left: 6, top: 22, backgroundColor: accent }}
							/>
						)}
						<NotificationIcon n={x} />
						<View className="min-w-0 flex-1">
							<NotificationText n={x} />
							{x.snippet && (
								<Text
									numberOfLines={1}
									className="mt-0.5 font-normal text-sm"
									style={{ color: q.text2 }}
								>
									{x.snippet}
								</Text>
							)}
							<View className="mt-1.5 flex-row items-center gap-1.5">
								<Icon
									name={TYPE_ICON[x.type] ?? "solar:refresh-linear"}
									size={11}
									color={q.text3}
								/>
								{x.projectTitle && (
									<>
										<View
											className="size-1.5 rounded-sm"
											style={{ backgroundColor: projectColor(x.projectColor) }}
										/>
										<Text
											className="font-normal text-xs"
											style={{ color: q.text3 }}
										>
											{x.projectTitle}
										</Text>
									</>
								)}
								<Text
									className="font-normal text-xs"
									style={{ color: q.text3 }}
								>
									· {ago(x.createdAt)}
								</Text>
							</View>
						</View>
						<Pressable
							accessibilityRole="button"
							accessibilityLabel={x.read ? "Mark as unread" : "Mark as read"}
							onPress={() => toggleRead(x)}
							hitSlop={8}
							className="size-7 items-center justify-center"
						>
							<Icon
								name={
									x.read ? "solar:letter-linear" : "solar:letter-opened-linear"
								}
								size={14}
								color={q.text2}
							/>
						</Pressable>
					</Pressable>
				))
			) : (
				<Empty
					icon="solar:inbox-linear"
					title="You're all caught up."
					hint={
						unread
							? "No unread notifications in this category."
							: "New mentions, assignments, and comments will show up here."
					}
				/>
			)}
		</Page>
	);
}
