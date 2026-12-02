import { router } from "expo-router";
import { Spinner, useThemeColor } from "heroui-native";
import { useState } from "react";
import { Image, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useUniwind } from "uniwind";
import {
	NOTIFICATION_COUNTS,
	SHELL,
	type WorkspaceSummary,
} from "@zadaci/shared/graphql/operations";
import { can } from "@zadaci/shared/lib/permissions";
import { toast } from "@zadaci/shared/lib/toast";
import { Icon, type IconName, iconOf } from "@/icons";
import { authClient, signOut } from "@/lib/auth";
import { useQuery } from "@/lib/query";
import { type Appearance, appearance, setAppearance } from "@/lib/theme";
import { openOnWebsite } from "@/lib/website";
import { setWorkspace, useWorkspace } from "@/lib/workspaces";
import { projectColor } from "@/workspace/parts";
import { Av, PickPill, useQ } from "@/workspace/task-bits";
import { ScrollView } from "react-native";

// The website's sidebar (components/shell/app-sidebar.tsx and nav.ts) as a page: the workspace,
// the main pages, the workspace's pages, projects, notes, teams, then help, feedback, settings and
// your account.

type Item = { path: string; label: string; icon: IconName };
const MAIN: Item[] = [
	{ path: "", label: "Home", icon: "solar:home-2-linear" },
	{ path: "inbox", label: "Inbox", icon: "solar:inbox-linear" },
	{ path: "chat", label: "Chat", icon: "solar:chat-round-dots-linear" },
	{ path: "my-tasks", label: "My Tasks", icon: "solar:check-circle-linear" },
	{ path: "favorites", label: "Favorites", icon: "solar:star-linear" },
	{ path: "notifications", label: "Notifications", icon: "solar:bell-linear" },
];
const WORKSPACE: Item[] = [
	{ path: "overview", label: "Overview", icon: "solar:widget-2-linear" },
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
	{ path: "bookmarks", label: "Bookmarks", icon: "solar:bookmark-linear" },
	{ path: "calendar", label: "Calendar", icon: "solar:calendar-linear" },
	{ path: "timeline", label: "Timeline", icon: "hugeicons:chart-gantt" },
	{
		path: "members",
		label: "Members",
		icon: "solar:users-group-rounded-linear",
	},
	{ path: "activity", label: "Activity", icon: "hugeicons:activity-01" },
];
/** Pages the app has; the rest open on the website for now. */
const IN_APP: Record<
	string,
	"/" | "/inbox" | "/chat" | "/my-tasks" | "/notifications" | "/projects"
> = {
	"": "/",
	inbox: "/inbox",
	chat: "/chat",
	"my-tasks": "/my-tasks",
	notifications: "/notifications",
	projects: "/projects",
};

function WorkspaceLogo({ ws }: { ws: WorkspaceSummary }) {
	if (ws.imageUrl)
		return (
			<Image
				source={{ uri: ws.imageUrl }}
				style={{ width: 22, height: 22, borderRadius: 6 }}
			/>
		);
	return (
		<View
			className="size-[22px] items-center justify-center rounded-md"
			style={{ backgroundColor: ws.color ?? "#ea5a32" }}
		>
			<Text className="font-semibold text-xs text-white">
				{ws.name[0]?.toUpperCase()}
			</Text>
		</View>
	);
}

export default function More() {
	const insets = useSafeAreaInsets();
	const slug = useWorkspace();
	const q = useQ();
	const accent = useThemeColor("accent");
	useUniwind(); // redraw when the theme changes
	const user = authClient.useSession().data?.user;
	const shell = useQuery(SHELL, slug ? { slug } : null);
	const counts = useQuery(NOTIFICATION_COUNTS, slug ? { slug } : null).data
		?.workspace;
	const ws = shell.data?.workspace;
	const [leaving, setLeaving] = useState(false);
	const [, redraw] = useState(0);

	const go = (path: string) => {
		const route = IN_APP[path];
		if (route !== undefined) router.navigate(route);
		// shortcut: pages the app doesn't have yet open on the website (help and feedback live in
		// its sidebar menus, so they open the workspace there)
		else
			openOnWebsite(
				`/w/${slug}${path && path !== "help" && path !== "feedback" ? `/${path}` : ""}`,
			);
	};
	async function leave() {
		setLeaving(true);
		const error = await signOut();
		if (error) {
			setLeaving(false);
			return toast.error("Couldn't sign out", { desc: error });
		}
		toast.success("Signed out");
	}

	const row = (it: Item, ct?: number, dot?: boolean) => (
		<Pressable
			key={it.path}
			accessibilityRole="link"
			onPress={() => go(it.path)}
			className="h-10 flex-row items-center gap-3 rounded-lg px-2.5"
		>
			<Icon name={it.icon} size={17} color={q.text2} />
			<Text
				numberOfLines={1}
				className="flex-1 font-normal text-[15px] text-foreground"
			>
				{it.label}
			</Text>
			{!!ct &&
				(dot ? (
					<View
						className="size-1.5 rounded-full"
						style={{ backgroundColor: accent }}
					/>
				) : (
					<Text
						className="font-normal text-sm"
						style={{ fontFamily: "PlexMono-Medium", color: q.text3 }}
					>
						{ct}
					</Text>
				))}
		</Pressable>
	);
	const group = (title: string) => (
		<Text
			className="mt-5 mb-1 px-2.5 font-semibold text-xs uppercase tracking-[1px]"
			style={{ color: q.text3 }}
		>
			{title}
		</Text>
	);

	return (
		<ScrollView
			className="flex-1"
			style={{ backgroundColor: q.surface2 }}
			contentContainerStyle={{ paddingTop: insets.top + 8, paddingBottom: 24 }}
			contentContainerClassName="px-2"
		>
			{ws && (
				<PickPill
					label="Switch workspace"
					width={260}
					className="h-11 flex-row items-center gap-2.5 self-start rounded-lg px-2.5"
					pill={
						<>
							<WorkspaceLogo ws={ws} />
							<Text className="font-semibold text-[15px] text-foreground">
								{ws.name}
							</Text>
							<Icon
								name="solar:sort-vertical-linear"
								size={13}
								color={q.text3}
							/>
						</>
					}
					heading="Workspaces"
					items={(shell.data?.workspaces ?? []).map((w) => ({
						id: w.slug,
						name: w.name,
						icon: <WorkspaceLogo ws={w} />,
						on: w.slug === slug,
					}))}
					onPick={(s) => s !== slug && setWorkspace(s)}
				/>
			)}
			<View className="mt-1">
				{MAIN.map((it) =>
					row(
						it,
						it.path === "inbox"
							? counts?.unreadInbox
							: it.path === "notifications"
								? counts?.unreadNotifications
								: it.path === "my-tasks"
									? counts?.myOpenTasks
									: undefined,
						it.path === "inbox",
					),
				)}
			</View>
			{group("Workspace")}
			{WORKSPACE.map((it) => row(it))}

			<View className="mt-5 mb-1 flex-row items-center px-2.5">
				<Text
					className="flex-1 font-semibold text-xs uppercase tracking-[1px]"
					style={{ color: q.text3 }}
				>
					Projects
				</Text>
				{can(ws?.role, "createProjects", ws?.settings) && (
					<Pressable
						accessibilityRole="button"
						accessibilityLabel="New project"
						onPress={() => router.push("/new-project")}
						hitSlop={8}
					>
						<Icon name="hugeicons:plus-sign" size={14} color={q.text3} />
					</Pressable>
				)}
			</View>
			{ws?.projects
				.filter((p) => p.status !== "complete")
				.map((p) => (
					<Pressable
						key={p.id}
						accessibilityRole="link"
						onPress={() => go(`p/${p.id}`)}
						className="h-10 flex-row items-center gap-3 rounded-lg px-2.5"
					>
						<View
							className="size-[22px] items-center justify-center rounded-md"
							style={{ backgroundColor: `${projectColor(p.color)}22` }}
						>
							<Icon
								name={iconOf(p.icon ?? "icon-[solar--folder-linear]")}
								size={13}
								color={projectColor(p.color)}
							/>
						</View>
						<Text
							numberOfLines={1}
							className="flex-1 font-normal text-[15px] text-foreground"
						>
							{p.title}
						</Text>
						<Icon
							name="solar:alt-arrow-right-linear"
							size={14}
							color={q.text3}
						/>
					</Pressable>
				))}
			{row({ path: "archive", label: "Archive", icon: "solar:archive-linear" })}

			{group("Notes")}
			<Pressable
				accessibilityRole="button"
				onPress={() => go("notes")}
				className="h-10 flex-row items-center gap-3 rounded-lg px-2.5"
			>
				<Icon name="hugeicons:plus-sign" size={15} color={q.text3} />
				<Text className="font-normal text-[15px]" style={{ color: q.text3 }}>
					Add a page
				</Text>
			</Pressable>

			{!!ws?.teams.length && (
				<>
					{group("Teams")}
					{ws.teams.map((t) =>
						row({
							path: `teams/${t.id}`,
							label: t.name,
							icon: t.icon
								? iconOf(t.icon)
								: "solar:users-group-rounded-linear",
						}),
					)}
				</>
			)}

			<View className="mt-5 border-t border-border pt-2">
				{row({
					path: "help",
					label: "Help & resources",
					icon: "solar:question-circle-linear",
				})}
				{row({
					path: "feedback",
					label: "Send feedback",
					icon: "solar:chat-square-like-linear",
				})}
				{row({
					path: "settings",
					label: "Settings",
					icon: "solar:settings-linear",
				})}
				{user && (
					<PickPill
						label="Account menu"
						width={270}
						className="h-11 flex-row items-center gap-3 rounded-lg px-2.5"
						pill={
							<>
								<Av name={user.name} image={user.image} size={22} />
								<Text
									numberOfLines={1}
									className="flex-1 font-medium text-[15px] text-foreground"
								>
									{user.name}
								</Text>
								<Icon
									name="solar:sort-vertical-linear"
									size={13}
									color={q.text3}
								/>
							</>
						}
						content={(close) => (
							<View>
								<View className="flex-row items-center gap-2.5 px-2 pt-2 pb-2.5">
									<Av name={user.name} image={user.image} size={36} />
									<View className="min-w-0 flex-1">
										<Text className="font-semibold text-sm text-foreground">
											{user.name}
										</Text>
										<Text
											numberOfLines={1}
											className="font-normal text-xs"
											style={{ color: q.text3 }}
										>
											{user.email}
										</Text>
									</View>
								</View>
								<View
									className="-mx-1 my-1 h-px"
									style={{ backgroundColor: q.divider }}
								/>
								<Pressable
									onPress={() => {
										close();
										openOnWebsite(`/w/${slug}/settings?sec=profile`);
									}}
									className="h-9 flex-row items-center gap-2.5 rounded-lg px-2"
								>
									<Icon
										name="solar:settings-linear"
										size={15}
										color={q.text2}
									/>
									<Text className="font-normal text-sm text-foreground">
										Account settings
									</Text>
								</Pressable>
								<View
									className="-mx-1 my-1 h-px"
									style={{ backgroundColor: q.divider }}
								/>
								<Text className="px-2 pt-1 pb-1 font-semibold text-xs uppercase tracking-[0.8px] text-muted">
									Theme
								</Text>
								<View
									className="mx-1.5 mb-1.5 flex-row rounded-lg p-0.5"
									style={{ backgroundColor: q.surface2 }}
								>
									{(
										[
											["light", "sun", "Light"],
											["dark", "moon", "Dark"],
											["system", "solar:widget-linear", "System"],
										] as const
									).map(([k, icon, n]) => {
										const on = appearance() === k;
										return (
											<Pressable
												key={k}
												accessibilityRole="button"
												accessibilityState={{ selected: on }}
												onPress={() => {
													setAppearance(k as Appearance);
													redraw((x) => x + 1);
												}}
												className={`h-8 flex-1 flex-row items-center justify-center gap-1 rounded-md ${on ? "bg-surface" : ""}`}
											>
												<Icon
													name={icon}
													size={13}
													color={on ? undefined : q.text2}
												/>
												<Text
													className="font-medium text-sm"
													style={on ? undefined : { color: q.text2 }}
												>
													{n}
												</Text>
											</Pressable>
										);
									})}
								</View>
								<View
									className="-mx-1 my-1 h-px"
									style={{ backgroundColor: q.divider }}
								/>
								<Pressable
									onPress={leave}
									disabled={leaving}
									className="h-9 flex-row items-center gap-2.5 rounded-lg px-2"
								>
									{leaving ? (
										<Spinner size="sm" />
									) : (
										<Icon name="logOut" size={15} color={q.text2} />
									)}
									<Text className="font-normal text-sm text-foreground">
										{leaving ? "Signing out…" : "Sign out"}
									</Text>
								</Pressable>
							</View>
						)}
					/>
				)}
			</View>
		</ScrollView>
	);
}
