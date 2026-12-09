import { router } from "expo-router";
import { Button, useThemeColor } from "heroui-native";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import {
	MARK_ALL_NOTIFICATIONS_READ,
	NOTIFICATION_COUNTS,
	NOTIFICATIONS,
	type NotificationItem,
	SET_NOTIFICATION_READ,
} from "@zadaci/shared/graphql/operations";
import { ago, byDay } from "@zadaci/shared/lib/time";
import { toast } from "@zadaci/shared/lib/toast";
import { Icon } from "@/icons";
import { graphql } from "@/lib/api";
import { loadQuery, useQuery } from "@/lib/query";
import { useOwner } from "@/lib/use-data";
import { openTask } from "@/tasks/context";
import { useWorkspace } from "@/lib/workspaces";
import { NotificationIcon, NotificationText } from "@/workspace/notifications";
import { SkeletonRows } from "@/workspace/parts";
import { Page, PageHead } from "@/workspace/shell";
import { useQ } from "@/workspace/task-bits";

/** The website's Notifications (routes/_authed/w/$slug/notifications.tsx). */
export default function Notifications() {
	const slug = useWorkspace();
	const q = useQ();
	const accent = useThemeColor("accent");
	const owner = useOwner();
	const [filter, setFilter] = useState<"all" | "unread">("all");
	const n = useQuery(
		NOTIFICATIONS,
		slug ? { slug, unread: filter === "unread" } : null,
	);
	const ws = n.data?.workspace;
	const unread = ws?.unreadNotifications ?? 0;
	const items = ws?.notifications ?? [];

	// read and unread show at once; put back with a note if the server refuses
	const setRead = (
		ids: string[] | "all",
		read: boolean,
		send: () => Promise<unknown>,
	) =>
		void n
			.change(send, (d) => {
				const w = d.workspace;
				if (!w) return;
				for (const x of w.notifications)
					if ((ids === "all" || ids.includes(x.id)) && x.read !== read) {
						x.read = read;
						w.unreadNotifications += read ? -1 : 1;
					}
			})
			// the tab bar's Alerts badge is its own answer, so it's fetched again
			.then(() => {
				if (owner && slug)
					loadQuery(owner, NOTIFICATION_COUNTS, { slug }).catch(() => {});
			})
			.catch((e: Error) =>
				toast.error("Couldn't update the notification", { desc: e.message }),
			);
	const markAll = () =>
		slug &&
		setRead("all", true, () => graphql(MARK_ALL_NOTIFICATIONS_READ, { slug }));
	const toggleRead = (x: NotificationItem) =>
		slug &&
		setRead([x.id], !x.read, () =>
			graphql(SET_NOTIFICATION_READ, { slug, id: x.id, read: !x.read }),
		);
	// opening one marks it read quietly, then goes to its project (as the website does)
	const open = (x: NotificationItem) => {
		if (slug && !x.read)
			setRead([x.id], true, () =>
				graphql(SET_NOTIFICATION_READ, { slug, id: x.id, read: true }),
			);
		if (x.taskId) openTask(x.taskId);
		else if (x.projectId)
			router.push({ pathname: "/p/[id]", params: { id: x.projectId } });
	};

	return (
		<Page title="Notifications" refreshing={n.refreshing} onRefresh={n.refresh}>
			<PageHead
				title="Notifications"
				sub="Updates on tasks and projects you follow."
				badge={
					unread > 0 && (
						<View
							className="rounded-md px-2 py-0.5"
							style={{ backgroundColor: `${accent}1f` }}
						>
							<Text className="font-medium text-sm text-accent">
								{unread} unread
							</Text>
						</View>
					)
				}
			>
				<View className="flex-row items-center gap-2">
					<View
						className="flex-row rounded-lg p-0.5"
						style={{ backgroundColor: q.surface2 }}
					>
						{(
							[
								["all", "All"],
								["unread", "Unread"],
							] as const
						).map(([k, label]) => (
							<Pressable
								key={k}
								accessibilityRole="button"
								accessibilityState={{ selected: filter === k }}
								onPress={() => setFilter(k)}
								className={`h-8 justify-center rounded-md px-2.5 ${filter === k ? "bg-surface" : ""}`}
							>
								<Text
									className="font-medium text-sm text-foreground"
									style={filter === k ? undefined : { color: q.text2 }}
								>
									{label}
								</Text>
							</Pressable>
						))}
					</View>
					<Button
						variant="outline"
						size="sm"
						isDisabled={!unread}
						onPress={markAll}
					>
						<Icon name="solar:check-read-linear" size={14} />
						<Button.Label>Mark all as read</Button.Label>
					</Button>
					<Pressable
						accessibilityRole="button"
						accessibilityLabel="Notification preferences"
						onPress={() =>
							router.push({
								pathname: "/settings/[sec]",
								params: { sec: "notif-email" },
							})
						}
						className="size-9 items-center justify-center"
					>
						<Icon name="solar:settings-linear" size={17} color={q.text2} />
					</Pressable>
				</View>
			</PageHead>
			{!ws ? (
				n.error ? (
					<Text className="font-normal text-sm text-danger">{n.error}</Text>
				) : (
					<View className="overflow-hidden rounded-2xl border border-border bg-surface">
						<View className="-mt-px">
							<SkeletonRows rows={5} avatar />
						</View>
					</View>
				)
			) : items.length ? (
				byDay(items).map(([day, list]) => (
					<View key={day} className="gap-2">
						<Text
							className="mt-2 font-semibold text-xs uppercase tracking-[1px]"
							style={{ color: q.text3 }}
						>
							{day}
						</Text>
						<View className="overflow-hidden rounded-2xl border border-border bg-surface">
							{list.map((x, i) => (
								<Pressable
									key={x.id}
									accessibilityRole="button"
									onPress={() => open(x)}
									className={`flex-row items-start gap-3 px-3.5 py-3 ${i ? "border-t border-border" : ""}`}
									style={
										!x.read ? { backgroundColor: `${accent}0d` } : undefined
									}
								>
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
										<Text
											className="mt-1 font-normal text-xs"
											style={{ color: q.text3 }}
										>
											{x.projectTitle && `${x.projectTitle} · `}
											{ago(x.createdAt)}
										</Text>
									</View>
									{!x.read && (
										<View
											accessibilityLabel="Unread"
											className="mt-2 size-[7px] rounded-full"
											style={{ backgroundColor: accent }}
										/>
									)}
									<Pressable
										accessibilityRole="button"
										accessibilityLabel={
											x.read ? "Mark as unread" : "Mark as read"
										}
										onPress={() => toggleRead(x)}
										hitSlop={8}
										className="size-7 items-center justify-center"
									>
										<Icon
											name={x.read ? "solar:letter-linear" : "tick"}
											size={14}
											color={q.text2}
										/>
									</Pressable>
								</Pressable>
							))}
						</View>
					</View>
				))
			) : (
				<View className="items-center gap-1.5 rounded-2xl border border-border bg-surface px-6 py-8">
					<View
						className="mb-1 size-10 items-center justify-center rounded-xl"
						style={{ backgroundColor: q.surface2 }}
					>
						<Icon name="solar:bell-off-linear" size={20} color={q.text2} />
					</View>
					<Text className="font-semibold text-sm text-foreground">
						You're all caught up.
					</Text>
					<Text
						className="text-center font-normal text-sm"
						style={{ color: q.text2 }}
					>
						No unread notifications. We'll let you know when something needs
						you.
					</Text>
					{filter === "unread" && (
						<Button
							variant="outline"
							size="sm"
							onPress={() => setFilter("all")}
							className="mt-2"
						>
							<Button.Label>Show all</Button.Label>
						</Button>
					)}
				</View>
			)}
		</Page>
	);
}
