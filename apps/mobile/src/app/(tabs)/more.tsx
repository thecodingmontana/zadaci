import * as Application from "expo-application";
import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { Skeleton, Spinner, useThemeColor } from "heroui-native";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useUniwind } from "uniwind";
import { NOTIFICATION_COUNTS, SHELL } from "@zadaci/shared/graphql/operations";
import { ROLE_LABEL } from "@zadaci/shared/lib/preferences";
import { SPONSOR_URL } from "@zadaci/shared/lib/credits";
import { toast } from "@zadaci/shared/lib/toast";
import { Icon, type IconName } from "@/icons";
import { authClient, signOut } from "@/lib/auth";
import { useQuery } from "@/lib/query";
import { toggleTheme } from "@/lib/theme";
import { setWorkspace, useWorkspace } from "@/lib/workspaces";
import { runUpdateCheck } from "@/update-prompt";
import { Group, Row, WorkspaceLogo } from "@/workspace/list";
import { Avatar, TabScreen } from "@/workspace/parts";
import { useMyLooks } from "@/lib/looks";

// The website's sidebar (components/shell/nav.ts), as a page.
/** Each section's page in the app. */
const IN_APP: Record<
	string,
	| "/inbox"
	| "/projects"
	| "/settings"
	| "/overview"
	| "/chat"
	| "/tasks"
	| "/calendar"
	| "/timeline"
	| "/activity"
	| "/archive"
	| "/bookmarks"
	| "/notes"
	| "/favorites"
	| "/members"
	| "/teams"
	| "/focus"
> = {
	overview: "/overview",
	focus: "/focus",
	settings: "/settings",
	inbox: "/inbox",
	projects: "/projects",
	chat: "/chat",
	tasks: "/tasks",
	calendar: "/calendar",
	timeline: "/timeline",
	activity: "/activity",
	archive: "/archive",
	bookmarks: "/bookmarks",
	notes: "/notes",
	favorites: "/favorites",
	members: "/members",
	teams: "/teams",
};

const SECTIONS: {
	path: string;
	label: string;
	icon: IconName;
	count?: "inbox" | "archive";
}[] = [
	{ path: "overview", label: "Overview", icon: "solar:widget-2-linear" },
	{ path: "focus", label: "Focus", icon: "solar:stopwatch-linear" },
	{ path: "inbox", label: "Inbox", icon: "solar:inbox-linear", count: "inbox" },
	{ path: "chat", label: "Chat", icon: "solar:chat-round-dots-linear" },
	{ path: "favorites", label: "Favorites", icon: "solar:star-linear" },
	{
		path: "projects",
		label: "Projects",
		icon: "solar:folder-with-files-linear",
	},
	{
		path: "tasks",
		label: "Tasks",
		icon: "solar:checklist-minimalistic-linear",
	},
	{ path: "notes", label: "Notes", icon: "solar:document-text-linear" },
	{ path: "bookmarks", label: "Bookmarks", icon: "solar:bookmark-linear" },
	{ path: "calendar", label: "Calendar", icon: "solar:calendar-linear" },
	{ path: "timeline", label: "Timeline", icon: "hugeicons:chart-gantt" },
	{
		path: "members",
		label: "Members",
		icon: "solar:users-group-rounded-linear",
	},
	{
		path: "teams",
		label: "Teams",
		icon: "solar:users-group-two-rounded-linear",
	},
	{ path: "activity", label: "Activity", icon: "hugeicons:activity-01" },
	{
		path: "archive",
		label: "Archive",
		icon: "solar:archive-linear",
		count: "archive",
	},
	{ path: "settings", label: "Settings", icon: "solar:settings-linear" },
];

/** More: the workspace, every part of it, its projects, and your account. */
export default function More() {
	const slug = useWorkspace();
	const shell = useQuery(SHELL, slug ? { slug } : null);
	const counts = useQuery(NOTIFICATION_COUNTS, slug ? { slug } : null);
	const user = authClient.useSession().data?.user;
	const { frame } = useMyLooks().looks;
	const { theme } = useUniwind();
	const muted = useThemeColor("muted");
	const [switching, setSwitching] = useState(false);
	const [leaving, setLeaving] = useState(false);
	const [checking, setChecking] = useState(false);
	const ws = shell.data?.workspace;
	const c = counts.data?.workspace;

	async function leave() {
		setLeaving(true);
		const error = await signOut();
		if (error) {
			setLeaving(false);
			return toast.error("Couldn't sign out", { desc: error });
		}
		toast.success("Signed out");
	}

	return (
		<TabScreen
			title="More"
			refreshing={shell.refreshing}
			onRefresh={() => {
				void shell.refresh();
				void counts.refresh();
			}}
		>
			<>
				{shell.error && !ws && (
					<Text className="font-normal text-sm text-danger">{shell.error}</Text>
				)}
				{!ws ? (
					<View className="flex-row items-center gap-3 rounded-2xl border border-border bg-surface p-4">
						<Skeleton className="size-10 rounded-xl" />
						<View className="flex-1 gap-2">
							<Skeleton className="h-4 w-2/5 rounded-md" />
							<Skeleton className="h-3 w-1/3 rounded-md" />
						</View>
					</View>
				) : (
					<View className="overflow-hidden rounded-2xl border border-border bg-surface">
						<Pressable
							accessibilityRole="button"
							accessibilityLabel={`${ws.name}, switch workspace`}
							onPress={() => setSwitching(!switching)}
							className="flex-row items-center gap-3 p-4"
						>
							<WorkspaceLogo ws={ws} />
							<View className="min-w-0 flex-1">
								<Text
									numberOfLines={1}
									className="font-semibold text-base text-foreground"
								>
									{ws.name}
								</Text>
								<Text className="font-normal text-xs text-muted">
									{ROLE_LABEL[ws.role] ?? "Member"} · {ws.projects.length}{" "}
									projects
								</Text>
							</View>
							<Icon
								name="solar:alt-arrow-down-linear"
								size={18}
								color={muted}
							/>
						</Pressable>
						{switching &&
							shell.data?.workspaces.map((w) => (
								<Row
									key={w.id}
									label={w.name}
									onPress={() => {
										setSwitching(false);
										if (w.slug !== slug) setWorkspace(w.slug);
									}}
									right={
										w.slug === slug ? <Icon name="tick" size={18} /> : <View />
									}
									icon="solar:buildings-2-linear"
								/>
							))}
						{switching && (
							<Row
								icon="solar:add-circle-linear"
								label="Create workspace"
								onPress={() => {
									setSwitching(false);
									router.push("/onboarding");
								}}
							/>
						)}
					</View>
				)}

				<Group title="Workspace">
					{SECTIONS.map((s) => (
						<Row
							key={s.path}
							icon={s.icon}
							label={s.label}
							count={
								s.count === "inbox"
									? c?.unreadInbox
									: s.count === "archive"
										? c?.archivedCount
										: undefined
							}
							onPress={() => router.navigate(IN_APP[s.path])}
						/>
					))}
				</Group>

				<Group title="Account">
					<View className="flex-row items-center gap-3 px-4 py-3">
						<Avatar
							name={user?.name ?? ""}
							image={user?.image}
							size={32}
							frame={frame}
						/>
						<View className="min-w-0 flex-1">
							<Text
								numberOfLines={1}
								className="font-medium text-sm text-foreground"
							>
								{user?.name}
							</Text>
							<Text
								numberOfLines={1}
								className="font-normal text-xs text-muted"
							>
								{user?.email}
							</Text>
						</View>
					</View>
					<Row
						icon={theme === "dark" ? "sun" : "moon"}
						label={theme === "dark" ? "Light theme" : "Dark theme"}
						onPress={() => toggleTheme(theme)}
						right={<View />}
					/>
					<Row
						icon="solar:refresh-circle-linear"
						label={checking ? "Checking for updates…" : "Check for updates"}
						onPress={async () => {
							if (checking) return;
							setChecking(true);
							await runUpdateCheck();
							setChecking(false);
						}}
						right={
							checking ? (
								<Spinner size="sm" />
							) : (
								<Text className="font-normal text-xs text-muted">
									{Application.nativeApplicationVersion
										? `v${Application.nativeApplicationVersion}`
										: ""}
								</Text>
							)
						}
					/>
					<Row
						icon="solar:stars-linear"
						label="What's new"
						onPress={() => router.push("/changelog")}
					/>
					<Row
						icon="hugeicons:favourite"
						label="Credits"
						onPress={() => router.push("/credits")}
					/>
					<Row
						icon="solar:heart-linear"
						tint="#db61a2"
						label="Sponsor Zadaci"
						external
						onPress={() => void WebBrowser.openBrowserAsync(SPONSOR_URL)}
					/>
					<Row
						icon="logOut"
						label={leaving ? "Signing out…" : "Sign out"}
						onPress={leave}
						right={leaving ? <Spinner size="sm" /> : <View />}
					/>
				</Group>
			</>
		</TabScreen>
	);
}
