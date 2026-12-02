import { router } from "expo-router";
import { Spinner, useThemeColor } from "heroui-native";
import { useState } from "react";
import { Image, Pressable, Text, View } from "react-native";
import { useUniwind } from "uniwind";
import {
	NOTIFICATION_COUNTS,
	SHELL,
	type WorkspaceSummary,
} from "@zadaci/shared/graphql/operations";
import { ROLE_LABEL } from "@zadaci/shared/lib/preferences";
import { toast } from "@zadaci/shared/lib/toast";
import { Icon, type IconName } from "@/icons";
import { authClient, signOut } from "@/lib/auth";
import { useQuery } from "@/lib/query";
import { toggleTheme } from "@/lib/theme";
import { openOnWebsite } from "@/lib/website";
import { setWorkspace, useWorkspace } from "@/lib/workspaces";
import {
	Avatar,
	LoadingCards,
	projectColor,
	TabScreen,
} from "@/workspace/parts";

// The website's sidebar (components/shell/nav.ts), as a page. shortcut: the sections the app
// doesn't have yet open on the website, marked with an arrow; they move in as they're built.
/** The sections the app has its own pages for; the rest open on the website for now. */
const IN_APP: Record<string, "/inbox" | "/projects"> = {
	inbox: "/inbox",
	projects: "/projects",
};

const SECTIONS: {
	path: string;
	label: string;
	icon: IconName;
	count?: "inbox" | "archive";
}[] = [
	{ path: "overview", label: "Overview", icon: "solar:widget-2-linear" },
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

function WorkspaceLogo({
	ws,
	size = 40,
}: {
	ws: WorkspaceSummary;
	size?: number;
}) {
	if (ws.imageUrl)
		return (
			<Image
				source={{ uri: ws.imageUrl }}
				style={{ width: size, height: size, borderRadius: size / 4 }}
			/>
		);
	return (
		<View
			className="items-center justify-center"
			style={{
				width: size,
				height: size,
				borderRadius: size / 4,
				backgroundColor: ws.color ?? "#ea5a32",
			}}
		>
			<Text
				className="font-semibold text-white"
				style={{ fontSize: size * 0.42 }}
			>
				{ws.name[0]?.toUpperCase()}
			</Text>
		</View>
	);
}

/** A list row in the website's style: icon on a soft tile, label, a count, then where it goes. */
function Row({
	icon,
	tint,
	label,
	count,
	external,
	onPress,
	right,
}: {
	icon?: IconName;
	tint?: string;
	label: string;
	count?: number;
	external?: boolean;
	onPress: () => void;
	right?: React.ReactNode;
}) {
	const muted = useThemeColor("muted");
	const accent = useThemeColor("accent");
	return (
		<Pressable
			accessibilityRole="button"
			accessibilityHint={external ? "Opens on the website" : undefined}
			onPress={onPress}
			className="flex-row items-center gap-3 border-t border-border px-4 py-3"
		>
			{icon ? (
				<View
					className="size-8 items-center justify-center rounded-lg"
					style={{ backgroundColor: `${tint ?? accent}1f` }}
				>
					<Icon name={icon} size={17} color={tint ?? accent} />
				</View>
			) : (
				<View
					className="ml-3 mr-2.5 size-2.5 rounded-full"
					style={{ backgroundColor: tint }}
				/>
			)}
			<Text
				numberOfLines={1}
				className="min-w-0 flex-1 font-medium text-sm text-foreground"
			>
				{label}
			</Text>
			{!!count && (
				<View className="min-w-5 items-center rounded-full bg-accent px-1.5 py-0.5">
					<Text className="font-semibold text-xs text-accent-foreground">
						{count}
					</Text>
				</View>
			)}
			{right ?? (
				<Icon
					name={
						external
							? "solar:arrow-right-up-linear"
							: "solar:alt-arrow-right-linear"
					}
					size={16}
					color={muted}
				/>
			)}
		</Pressable>
	);
}

function Group({
	title,
	children,
}: {
	title: string;
	children: React.ReactNode;
}) {
	return (
		<View className="gap-2">
			<Text className="px-1 font-semibold text-xs uppercase tracking-[1px] text-muted">
				{title}
			</Text>
			{/* the card clips the first row's top line, so rows can all draw one */}
			<View className="overflow-hidden rounded-2xl border border-border bg-surface">
				<View style={{ marginTop: -1 }}>{children}</View>
			</View>
		</View>
	);
}

/** More: the workspace, every part of it, its projects, and your account. */
export default function More() {
	const slug = useWorkspace();
	const shell = useQuery(SHELL, slug ? { slug } : null);
	const counts = useQuery(NOTIFICATION_COUNTS, slug ? { slug } : null);
	const user = authClient.useSession().data?.user;
	const { theme } = useUniwind();
	const muted = useThemeColor("muted");
	const [switching, setSwitching] = useState(false);
	const [leaving, setLeaving] = useState(false);
	const ws = shell.data?.workspace;
	const c = counts.data?.workspace;
	const site = (path: string) => () => openOnWebsite(`/w/${slug}/${path}`);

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
			{!ws ? (
				shell.error ? (
					<Text className="font-normal text-sm text-danger">{shell.error}</Text>
				) : (
					<LoadingCards />
				)
			) : (
				<>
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
					</View>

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
								external={!IN_APP[s.path]}
								onPress={() => {
									const page = IN_APP[s.path];
									if (page) router.navigate(page);
									else site(s.path)();
								}}
							/>
						))}
					</Group>

					{ws.projects.length > 0 && (
						<Group title="Projects">
							{ws.projects.map((p) => (
								<Row
									key={p.id}
									tint={projectColor(p.color)}
									label={p.title}
									external
									onPress={site(`p/${p.id}`)}
								/>
							))}
						</Group>
					)}

					<Group title="Account">
						<View className="flex-row items-center gap-3 px-4 py-3">
							<Avatar name={user?.name ?? ""} image={user?.image} size={32} />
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
							icon="logOut"
							label={leaving ? "Signing out…" : "Sign out"}
							onPress={leave}
							right={leaving ? <Spinner size="sm" /> : <View />}
						/>
					</Group>
				</>
			)}
		</TabScreen>
	);
}
