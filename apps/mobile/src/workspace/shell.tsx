import { router } from "expo-router";
import { useThemeColor } from "heroui-native";
import type { ReactNode } from "react";
import {
	Pressable,
	RefreshControl,
	ScrollView,
	Text,
	View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { NOTIFICATION_COUNTS, SHELL } from "@zadaci/shared/graphql/operations";
import { can, canInvite, hasRight } from "@zadaci/shared/lib/permissions";
import { Icon } from "@/icons";
import { useQuery } from "@/lib/query";
import { openOnWebsite } from "@/lib/website";
import { useWorkspace } from "@/lib/workspaces";
import { PickPill, useQ } from "./task-bits";

// The website's shell on a phone (components/shell/topbar.tsx): the top bar over every page, and
// the page frame under it.

/** ☰ (the sidebar), the page's name, search, Zad, notifications, and + for the Create menu. */
export function TopBar({ title }: { title: string }) {
	const insets = useSafeAreaInsets();
	const q = useQ();
	const accent = useThemeColor("accent");
	const surface = useThemeColor("surface");
	const slug = useWorkspace();
	const shell = useQuery(SHELL, slug ? { slug } : null).data?.workspace;
	const unread =
		useQuery(NOTIFICATION_COUNTS, slug ? { slug } : null).data?.workspace
			?.unreadNotifications ?? 0;
	const canCreateTask = !!shell?.projects.some(
		(p) => p.status !== "complete" && hasRight(p.myAccess, "edit"),
	);
	const icon = (
		name: Parameters<typeof Icon>[0]["name"],
		label: string,
		onPress: () => void,
	) => (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={label}
			onPress={onPress}
			className="size-9 items-center justify-center rounded-lg"
		>
			<Icon name={name} size={18} color={q.text2} />
		</Pressable>
	);
	return (
		<View
			className="flex-row items-center gap-1 border-b border-border bg-surface pr-2.5 pl-1.5"
			style={{ paddingTop: insets.top, height: insets.top + 50 }}
		>
			{icon("solar:hamburger-menu-linear", "Open menu", () =>
				router.navigate("/more"),
			)}
			<Text
				numberOfLines={1}
				className="ml-1 min-w-0 flex-1 font-medium text-sm text-foreground"
			>
				{title}
			</Text>
			{/* shortcut: search and Zad open on the website until the app has them */}
			{icon("solar:magnifer-linear", "Search", () =>
				openOnWebsite(`/w/${slug}`),
			)}
			{icon("hugeicons:ai-magic", "Zad", () => openOnWebsite(`/w/${slug}`))}
			<Pressable
				accessibilityRole="button"
				accessibilityLabel={
					unread ? `Notifications, ${unread} unread` : "Notifications"
				}
				onPress={() => router.navigate("/notifications")}
				className="size-9 items-center justify-center rounded-lg"
			>
				<Icon name="solar:bell-linear" size={18} color={q.text2} />
				{unread > 0 && (
					<View
						className="absolute size-[7px] rounded-full"
						style={{
							top: 6,
							right: 7,
							backgroundColor: accent,
							borderWidth: 2,
							borderColor: surface,
						}}
					/>
				)}
			</Pressable>
			<PickPill
				label="Create new"
				width={220}
				heading="Create"
				className="ml-1 size-9 items-center justify-center rounded-lg border border-border bg-surface"
				pill={<Icon name="hugeicons:plus-sign" size={15} />}
				items={[
					{
						id: "task",
						name: "Task",
						icon: (
							<Icon
								name="solar:check-circle-linear"
								size={16}
								color={q.text2}
							/>
						),
						disabled: !canCreateTask,
					},
					{
						id: "project",
						name: "Project",
						icon: (
							<Icon
								name="solar:folder-with-files-linear"
								size={16}
								color={q.text2}
							/>
						),
						disabled: !can(shell?.role, "createProjects", shell?.settings),
					},
					{
						id: "team",
						name: "Team",
						icon: (
							<Icon
								name="solar:users-group-rounded-linear"
								size={16}
								color={q.text2}
							/>
						),
					},
					{
						id: "invite",
						name: "Invite member",
						icon: (
							<Icon name="solar:user-plus-linear" size={16} color={q.text2} />
						),
						separator: true,
						disabled: !canInvite(shell?.role, shell?.settings),
					},
				]}
				onPick={(id) => {
					if (id === "task") router.push("/new-task");
					else if (id === "project") router.push("/new-project");
					// shortcut: teams and members open on the website until the app has them
					else if (id === "team") openOnWebsite(`/w/${slug}/teams?new=true`);
					else openOnWebsite(`/w/${slug}/settings?sec=members`);
				}}
			/>
		</View>
	);
}

/** A page under the top bar: the website's gutter, pulled down to refresh. */
export function Page({
	title,
	children,
	refreshing = false,
	onRefresh,
	flush,
}: {
	title: string;
	children: ReactNode;
	refreshing?: boolean;
	onRefresh?: () => void;
	/** no side gutter (the website's .page.flush) */
	flush?: boolean;
}) {
	const accent = useThemeColor("accent");
	return (
		<View className="flex-1 bg-background">
			<TopBar title={title} />
			<ScrollView
				contentContainerClassName={flush ? "pb-8" : "gap-4 px-4 pt-5 pb-8"}
				refreshControl={
					onRefresh && (
						<RefreshControl
							refreshing={refreshing}
							onRefresh={onRefresh}
							tintColor={accent}
							colors={[accent]}
						/>
					)
				}
			>
				{children}
			</ScrollView>
		</View>
	);
}

/** The website's page heading: a title, a line under it, then its actions. */
export function PageHead({
	title,
	sub,
	badge,
	children,
}: {
	title: string;
	sub?: string;
	badge?: ReactNode;
	children?: ReactNode;
}) {
	return (
		<View className="gap-3">
			<View className="gap-1">
				<View className="flex-row items-center gap-2">
					<Text
						className="font-semibold text-[22px] text-foreground"
						style={{ letterSpacing: -0.3 }}
					>
						{title}
					</Text>
					{badge}
				</View>
				{sub && (
					<Text className="font-normal text-[15px] leading-5 text-muted">
						{sub}
					</Text>
				)}
			</View>
			{children}
		</View>
	);
}
