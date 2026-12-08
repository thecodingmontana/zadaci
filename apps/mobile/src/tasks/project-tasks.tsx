import { router } from "expo-router";
import { Button, useThemeColor } from "heroui-native";
import { type ReactNode, useDeferredValue, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import type { SavedView } from "@zadaci/shared/graphql/operations";
import { applyView, groupTasks } from "@zadaci/shared/lib/view-engine";
import { Icon, type IconName } from "@/icons";
import { Empty, SkeletonCards, SkeletonRows } from "@/workspace/parts";
import { BoardView } from "./board-view";
import { CalendarView } from "./calendar-view";
import { TaskViewProvider, useTaskView } from "./context";
import { ListView } from "./list-view";
import { SavedViewMenu, SaveViewButton } from "./saved-views";
import { ColumnsMenu, TableView } from "./table-view";
import {
	TimelineControls,
	TimelineView,
	useTimelineState,
} from "./timeline-view";
import {
	ALL_FIELDS,
	PROJECT_FIELDS,
	useViewState,
	ViewToolbar,
} from "./toolbar";
import { Refresh } from "@/workspace/refresh";

// A project's task tabs, as the website's (components/tasks/project-tasks.tsx): the toolbar,
// then one view of the tasks it filters, sorts and groups.

export type TaskViewType = "list" | "board" | "table" | "calendar" | "timeline";

export function ProjectTasks({
	slug,
	projectId,
	type,
	milestones,
	color,
	savedView,
}: {
	slug: string;
	projectId: string;
	type: TaskViewType;
	/** shown on the timeline */
	milestones: { id: string; name: string; date: string }[];
	color: string;
	/** a saved view tab: its own filters, starting from the saved ones */
	savedView?: SavedView;
}) {
	return (
		<TaskViewProvider slug={slug} projectId={projectId}>
			<Body
				slug={slug}
				projectId={projectId}
				type={type}
				savedView={savedView}
				milestones={milestones.map((m) => ({ ...m, color }))}
			/>
		</TaskViewProvider>
	);
}

/** One view of the tasks: a project's (projectId) or, without one, every project's. */
export function Body({
	slug,
	projectId,
	savedView,
	type,
	milestones,
	extra,
}: {
	slug: string;
	projectId?: string;
	/** the workspace pages: a switch between layouts, before New task */
	extra?: ReactNode;
	savedView?: SavedView;
	type: TaskViewType;
	milestones: { id: string; name: string; date: string; color: string }[];
}) {
	const ctx = useTaskView();
	const { tasks, members, projects, member, project, canEdit } = ctx;
	const onAccent = useThemeColor("accent-foreground");
	const accent = useThemeColor("accent");
	const [view, setView] = useViewState(
		savedView
			? `sv:${savedView.id}`
			: projectId
				? `p:${projectId}`
				: `ws:${type}`,
		{
			hidden: ["start", "created", "deps", ...(projectId ? ["project"] : [])],
			...(savedView && { filters: savedView.filters }),
		},
	);
	const [tl, setTl] = useTimelineState(
		projectId ?? "ws",
		projectId ? "status" : "project",
	);
	const [todayTick, setTodayTick] = useState(0);
	const shown = applyView(tasks, view, {
		assignee: (id) => member(id)?.name ?? "zzz",
		project: (id) => project(id)?.title ?? "",
	});
	const groups = groupTasks(shown, view.group, { members, projects });
	const editable = projectId
		? canEdit(projectId)
		: projects.some((p) => canEdit(p.id));
	// the website's workspace timeline has no New task
	const add =
		editable && (projectId || type !== "timeline")
			? () =>
					router.push({
						pathname: "/new-task",
						params: projectId ? { projectId } : {},
					})
			: undefined;
	const addBtn = add && (
		<Button size="sm" onPress={add}>
			<Icon name="hugeicons:plus-sign" size={13} color={onAccent} />
			<Button.Label>New task</Button.Label>
		</Button>
	);
	const right = (
		<View className="flex-row items-center gap-1">
			{extra}
			{editable &&
				projectId &&
				(savedView ? (
					<SavedViewMenu slug={slug} projectId={projectId} view={savedView} />
				) : (
					<SaveViewButton
						slug={slug}
						projectId={projectId}
						filters={view.filters}
					/>
				))}
			{addBtn}
		</View>
	);
	const toolbar = (opts: { group?: boolean; extra?: ReactNode }) => (
		<ViewToolbar
			view={view}
			setView={setView}
			fields={projectId ? PROJECT_FIELDS : ALL_FIELDS}
			group={opts.group ?? true}
			extra={opts.extra}
			right={right}
		/>
	);
	// pull to refresh on the states that have no list of their own
	const scroll = (children: ReactNode) => (
		<ScrollView
			contentContainerClassName="pb-8"
			refreshControl={
				<Refresh
					refreshing={ctx.refreshing}
					onRefresh={ctx.refresh}
					tintColor={accent}
					colors={[accent]}
				/>
			}
		>
			{children}
		</ScrollView>
	);
	const state = (
		icon: IconName,
		title: string,
		hint: string,
		action?: ReactNode,
	) =>
		scroll(
			<>
				<Empty icon={icon} title={title} hint={hint} />
				{action && <View className="items-center">{action}</View>}
			</>,
		);
	const emptyAll = state(
		"solar:checklist-minimalistic-linear",
		"No tasks here",
		"Add a task to get things moving.",
		addBtn,
	);
	const emptyFilter = state(
		"solar:magnifer-bug-linear",
		"No results found",
		"No tasks match this search or these filters.",
		<Button
			size="sm"
			variant="outline"
			onPress={() => setView({ filters: [], q: "" })}
		>
			<Button.Label>Clear search and filters</Button.Label>
		</Button>,
	);
	// the toolbar shows at once; only the tasks wait, in the view's own shape. A view (the
	// timeline, the board) is drawn after the first frame, in the background, so the tab, the
	// toolbar and scrolling answer at once instead of waiting for it
	const ready = useDeferredValue(true, false);
	const waiting =
		!ctx.loaded || !ready
			? ctx.error
				? scroll(
						<Text className="p-4 font-normal text-sm text-danger">
							{ctx.error}
						</Text>,
					)
				: scroll(
						<View className={type === "board" ? "p-3" : ""}>
							{type === "board" ? <SkeletonCards /> : <SkeletonRows rows={6} />}
						</View>,
					)
			: null;

	if (type === "board")
		return (
			<View className="flex-1">
				{toolbar({ group: false })}
				{waiting ??
					(!tasks.length ? (
						emptyAll
					) : shown.length ? (
						<BoardView
							tasks={shown}
							projectId={projectId}
							showProject={!projectId}
							storageKey={projectId ?? "tasks"}
							sort={view.sort}
						/>
					) : (
						emptyFilter
					))}
			</View>
		);
	if (type === "table")
		return (
			<View className="flex-1">
				{toolbar({
					extra: (
						<ColumnsMenu
							view={view}
							setView={setView}
							hideProject={!!projectId}
						/>
					),
				})}
				{waiting ??
					(!tasks.length ? (
						emptyAll
					) : shown.length ? (
						<TableView
							groups={groups}
							view={view}
							setView={setView}
							projectId={projectId}
							onNew={add}
						/>
					) : (
						emptyFilter
					))}
			</View>
		);
	if (type === "calendar")
		return (
			<View className="flex-1">
				{toolbar({ group: false })}
				{waiting ?? (
					<CalendarView
						tasks={shown}
						projectId={projectId}
						storageKey={projectId ?? "ws"}
					/>
				)}
			</View>
		);
	if (type === "timeline")
		return (
			<View className="flex-1">
				{toolbar({
					group: false,
					extra: (
						<TimelineControls
							state={tl}
							setState={setTl}
							onToday={() => setTodayTick((n) => n + 1)}
						/>
					),
				})}
				{waiting ?? (
					<TimelineView
						tasks={shown}
						milestones={milestones}
						zoom={tl.zoom}
						group={tl.group}
						project={projectId}
						todayTick={todayTick}
						onNew={add}
					/>
				)}
			</View>
		);
	return (
		<View className="flex-1">
			{toolbar({})}
			{waiting ??
				(!tasks.length ? (
					emptyAll
				) : !shown.length ? (
					emptyFilter
				) : (
					<ListView
						groups={groups}
						view={view}
						setView={setView}
						projectId={projectId}
					/>
				))}
		</View>
	);
}
