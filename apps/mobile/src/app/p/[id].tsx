import { router, useLocalSearchParams } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useThemeColor } from "heroui-native";
import { useEffect, useRef, useState, type ComponentRef } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
	runOnJS,
	SlideInLeft,
	SlideInRight,
	useAnimatedStyle,
	useSharedValue,
	withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
	ACTIVITY,
	PROJECT_PAGE,
	TOGGLE_FAVORITE,
} from "@zadaci/shared/graphql/operations";
import { toast } from "@zadaci/shared/lib/toast";
import { Icon, iconOf, type IconName } from "@/icons";
import { graphql } from "@/lib/api";
import { useQuery } from "@/lib/query";
import { openChatFor } from "@/chat/open-for";
import { useWorkspace } from "@/lib/workspaces";
import { ProjectActivity } from "@/project/activity";
import { ProjectEditSheet, ShareSheet } from "@/project/edit";
import { FilesView } from "@/project/files";
import { AutomationsSheet } from "@/project/automations";
import { BillingSheet } from "@/project/billing";
import { GitHubSheet } from "@/project/github";
import { ProjectMenu } from "@/project/menu";
import { type ProjectChange, ProjectOverview } from "@/project/overview";
import { ProjectTasks, type TaskViewType } from "@/tasks/project-tasks";
import { Empty, projectColor } from "@/workspace/parts";
import { useQ } from "@/workspace/task-bits";

// A project, as the website's project page (routes/_authed/w/$slug/p.$projectId.tsx): its header,
// a scrolling strip of tabs (Overview, the task views, Files, Activity, and saved views), and the
// open tab below. Every tab pulls to refresh.

const TABS: { tab: string; label: string; icon: IconName }[] = [
	{ tab: "overview", label: "Overview", icon: "solar:widget-2-linear" },
	{ tab: "board", label: "Board", icon: "hugeicons:kanban" },
	{ tab: "list", label: "List", icon: "solar:list-linear" },
	{ tab: "table", label: "Table", icon: "solar:table-linear" },
	{ tab: "calendar", label: "Calendar", icon: "solar:calendar-linear" },
	{ tab: "timeline", label: "Timeline", icon: "hugeicons:chart-gantt" },
	{ tab: "files", label: "Files", icon: "solar:paperclip-linear" },
	{ tab: "activity", label: "Activity", icon: "hugeicons:activity-01" },
];

export default function ProjectPage() {
	const { id, tab: startTab } = useLocalSearchParams<{
		id: string;
		tab?: string;
	}>();
	const slug = useWorkspace();
	const insets = useSafeAreaInsets();
	const q = useQ();
	const accent = useThemeColor("accent");
	const [tab, setTab] = useState(startTab ?? "board");
	const [editing, setEditing] = useState(false);
	const [sharing, setSharing] = useState(false);
	const [menu, setMenu] = useState(false);
	const [github, setGithub] = useState(false);
	const [billing, setBilling] = useState(false);
	const [automating, setAutomating] = useState(false);
	const page = useQuery(PROJECT_PAGE, slug ? { slug, projectId: id } : null);
	const feed = useQuery(
		ACTIVITY,
		slug ? { slug, filter: "all", projectId: id } : null,
	);
	const strip = useRef<ComponentRef<typeof ScrollView>>(null);
	const at = useRef<Record<string, { x: number; w: number }>>({});
	// the underline slides from tab to tab, as on Twitter
	const lineX = useSharedValue(0);
	const lineW = useSharedValue(0);
	const line = useAnimatedStyle(() => ({
		transform: [{ translateX: lineX.value }],
		width: lineW.value,
	}));
	const moveLine = (to: string, animate = true) => {
		const box = at.current[to];
		if (!box) return;
		const ease = { duration: animate ? 220 : 0 };
		lineX.set(withTiming(box.x, ease));
		lineW.set(withTiming(box.w, ease));
		// the open tab stays in sight in the scrolling strip
		strip.current?.scrollTo({ x: Math.max(0, box.x - 24), animated: true });
	};
	// eslint-disable-next-line react-hooks/exhaustive-deps -- runs when the open tab changes
	useEffect(() => moveLine(tab), [tab]);
	// which way the new tab slides in: 1 from the right, -1 from the left
	const [dir, setDir] = useState(1);

	const workspace = page.data?.workspace;
	const project = workspace?.project;
	const refreshing = page.refreshing || feed.refreshing;
	const refresh = async () => {
		await Promise.all([page.refresh(), feed.refresh()]);
	};
	const color = projectColor(project?.color);
	const starred = project?.isFavorite ?? false;
	const change: ProjectChange = (send, edit) =>
		page.change(
			send,
			edit &&
				((d) => {
					if (d.workspace?.project) edit(d.workspace.project);
				}),
		);

	const toggleStar = () => {
		if (!slug || !project) return;
		void change(
			() => graphql(TOGGLE_FAVORITE, { slug, projectId: project.id }),
			(p) => {
				p.isFavorite = !p.isFavorite;
			},
		).catch((error: Error) =>
			toast.error("Couldn't change favorites", { desc: error.message }),
		);
	};

	const tabs = [
		...TABS,
		...(project?.savedViews ?? []).map((v) => ({
			tab: `v:${v.id}`,
			label: v.name,
			icon: "hugeicons:filter" as IconName,
		})),
	];
	const savedView = project?.savedViews.find((v) => tab === `v:${v.id}`);
	const go = (next: string) => {
		const order = tabs.map((t) => t.tab);
		setDir(order.indexOf(next) >= order.indexOf(tab) ? 1 : -1);
		setTab(next);
	};
	const step = (by: number) => {
		const order = tabs.map((t) => t.tab);
		const next = order[order.indexOf(tab) + by];
		if (next) go(next);
	};
	// swiping the page moves to the next or previous tab, but only on the pages that don't scroll
	// sideways themselves: the task views (their toolbar, the list, board, table and timeline)
	// keep the swipe for their own scrolling
	const swipe = Gesture.Pan()
		.enabled(["overview", "files", "activity"].includes(tab))
		.activeOffsetX([-24, 24])
		.failOffsetY([-14, 14])
		.onEnd((e) => {
			if (e.translationX < -60 || e.velocityX < -600) runOnJS(step)(1);
			else if (e.translationX > 60 || e.velocityX > 600) runOnJS(step)(-1);
		});

	return (
		<View className="flex-1 bg-background" style={{ paddingTop: insets.top }}>
			<View className="flex-row items-center gap-2 px-2 pt-1.5 pb-2">
				<Pressable
					accessibilityRole="button"
					accessibilityLabel="Back"
					onPress={() => router.back()}
					className="size-9 items-center justify-center"
				>
					<Icon name="chevronLeft" size={20} color={q.text2} />
				</Pressable>
				<View
					className="size-8 items-center justify-center rounded-lg"
					style={{ backgroundColor: `${color}22` }}
				>
					<Icon
						name={iconOf(project?.icon ?? "icon-[solar--folder-linear]")}
						size={16}
						color={color}
					/>
				</View>
				<View className="min-w-0 flex-1">
					{project ? (
						<Text
							numberOfLines={1}
							className="font-semibold text-base text-foreground"
						>
							{project.title}
						</Text>
					) : (
						<View className="h-4 w-1/2 rounded-md bg-default" />
					)}
					{/* invoices Invloo made from this project (it notes them over MCP) */}
					{project?.invoiceLinks?.map((i) => (
						<Text
							key={i.url}
							accessibilityRole="link"
							numberOfLines={1}
							onPress={() => void WebBrowser.openBrowserAsync(i.url)}
							className="font-normal text-xs"
							style={{ color: q.text3 }}
						>
							Invoiced: {i.number}
						</Text>
					))}
				</View>
				{project && (
					<>
						<Pressable
							accessibilityRole="button"
							accessibilityLabel="Chat about this project"
							onPress={() =>
								openChatFor({
									kind: "project",
									id: project.id,
									title: project.title,
								})
							}
							className="size-9 items-center justify-center"
						>
							<Icon
								name="solar:chat-round-dots-linear"
								size={18}
								color={q.text2}
							/>
						</Pressable>
						<Pressable
							accessibilityRole="button"
							accessibilityLabel={
								starred ? "Remove from favorites" : "Add to favorites"
							}
							onPress={toggleStar}
							className="size-9 items-center justify-center"
						>
							<Icon
								name={starred ? "solar:star-bold" : "solar:star-linear"}
								size={18}
								color={starred ? q.amber : q.text2}
							/>
						</Pressable>
						<Pressable
							accessibilityRole="button"
							accessibilityLabel="Project options"
							onPress={() => setMenu(true)}
							className="size-9 items-center justify-center"
						>
							<Icon name="solar:menu-dots-bold" size={18} color={q.text2} />
						</Pressable>
					</>
				)}
			</View>

			<ScrollView
				ref={strip}
				horizontal
				showsHorizontalScrollIndicator={false}
				style={{ flexGrow: 0, flexShrink: 0 }}
				contentContainerClassName="gap-1 px-3"
				className="border-b border-border"
			>
				{tabs.map((t) => {
					const on = t.tab === tab;
					return (
						<Pressable
							key={t.tab}
							accessibilityRole="tab"
							accessibilityState={{ selected: on }}
							onLayout={(e) => {
								const { x, width } = e.nativeEvent.layout;
								at.current[t.tab] = { x, w: width };
								if (on) moveLine(t.tab, false);
							}}
							onPress={() => go(t.tab)}
							className="flex-row items-center gap-1.5 px-2.5 pt-1.5 pb-2.5"
						>
							<Icon name={t.icon} size={14} color={on ? accent : q.text2} />
							<Text
								className="font-medium text-sm"
								style={{ color: on ? accent : q.text2 }}
							>
								{t.label}
							</Text>
						</Pressable>
					);
				})}
				<Animated.View
					pointerEvents="none"
					className="absolute bottom-0 left-0 h-0.5 rounded-full"
					style={[{ backgroundColor: accent }, line]}
				/>
			</ScrollView>

			<GestureDetector gesture={swipe}>
				<Animated.View
					key={tab}
					className="flex-1"
					entering={(dir > 0 ? SlideInRight : SlideInLeft).duration(220)}
				>
					{page.error && !workspace ? (
						<Text className="p-4 font-normal text-sm text-danger">
							{page.error}
						</Text>
					) : workspace && !project ? (
						<Empty
							icon="solar:lock-keyhole-linear"
							title="You don't have access to this project"
							hint="Ask its lead to share it with you."
						/>
					) : !slug ? null : tab === "overview" ? (
						project && (
							<ProjectOverview
								slug={slug}
								project={project}
								stats={workspace?.projectStats.find(
									(s) => s.projectId === project.id,
								)}
								members={workspace?.members ?? []}
								teams={workspace?.teams ?? []}
								activity={feed.data?.workspace?.activity ?? []}
								onEdit={() => setEditing(true)}
								onShare={() => setSharing(true)}
								refreshing={refreshing}
								onRefresh={refresh}
								change={change}
							/>
						)
					) : tab === "activity" ? (
						<ProjectActivity
							slug={slug}
							activity={feed.data?.workspace?.activity}
							refreshing={feed.refreshing}
							onRefresh={feed.refresh}
						/>
					) : tab === "files" ? (
						<FilesView
							slug={slug}
							projectId={id}
							members={workspace?.members ?? []}
						/>
					) : tab.startsWith("v:") && !savedView ? (
						project && (
							<Empty
								icon="hugeicons:filter"
								title="This view was deleted"
								hint="Pick another tab to keep going."
							/>
						)
					) : (
						<ProjectTasks
							key={tab}
							slug={slug}
							projectId={id}
							type={(savedView?.type ?? tab) as TaskViewType}
							milestones={project?.milestones ?? []}
							color={color}
							savedView={savedView}
						/>
					)}
				</Animated.View>
			</GestureDetector>
			{project && editing && (
				<ProjectEditSheet
					slug={slug ?? ""}
					project={project}
					members={workspace?.members ?? []}
					teams={workspace?.teams ?? []}
					onClose={() => {
						setEditing(false);
						void page.reload();
					}}
				/>
			)}
			{project && menu && slug && (
				<ProjectMenu
					slug={slug}
					role={workspace?.role ?? "guest"}
					project={project}
					onEdit={() => setEditing(true)}
					onShare={() => setSharing(true)}
					onGitHub={() => setGithub(true)}
					onAutomations={() => setAutomating(true)}
					onBilling={() => setBilling(true)}
					onClose={() => setMenu(false)}
				/>
			)}
			{project && automating && slug && (
				<AutomationsSheet
					slug={slug}
					projectId={project.id}
					onClose={() => setAutomating(false)}
				/>
			)}
			{project && billing && slug && (
				<BillingSheet
					slug={slug}
					projectId={project.id}
					onClose={() => setBilling(false)}
				/>
			)}
			{project && github && slug && (
				<GitHubSheet
					slug={slug}
					projectId={project.id}
					onClose={() => {
						setGithub(false);
						void page.reload();
					}}
				/>
			)}
			{project && sharing && (
				<ShareSheet
					slug={slug ?? ""}
					project={project}
					members={workspace?.members ?? []}
					onClose={() => {
						setSharing(false);
						void page.reload();
					}}
				/>
			)}
		</View>
	);
}
