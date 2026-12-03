import { differenceInCalendarDays, format, parseISO } from "date-fns";
import { router } from "expo-router";
import { Button, useThemeColor } from "heroui-native";
import { useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import type { TaskItem } from "@zadaci/shared/graphql/operations";
import {
	isClosed,
	LABELS,
	PRIORITIES,
	priority,
	TASK_STATUSES,
	taskStatus,
} from "@zadaci/shared/lib/tasks";
import { daysUntil, relDay } from "@zadaci/shared/lib/time";
import {
	applyView,
	DEFAULT_VIEW,
	DUE_BUCKETS,
	type Filter,
	type FilterField,
	isOverdue,
	type SortField,
	type ViewState,
} from "@zadaci/shared/lib/view-engine";
import { Icon, type IconName } from "@/icons";
import { openOnWebsite } from "@/lib/website";
import { useWorkspace } from "@/lib/workspaces";
import { projectColor, SkeletonCards } from "@/workspace/parts";
import { Page, PageHead } from "@/workspace/shell";
import {
	labelColor,
	oneLine,
	PickPill,
	PrIcon,
	StatusIcon,
	useQ,
} from "@/workspace/task-bits";
import { useTasks } from "@/workspace/tasks";

// The website's My Tasks (components/tasks/workspace-tasks.tsx MyTasks + toolbar.tsx): mine,
// searched, filtered and sorted, in Overdue / Today / Upcoming / Completed.

const SORTS: [SortField, string][] = [
	["manual", "Manual"],
	["priority", "Priority"],
	["due", "Due date"],
	["start", "Start date"],
	["title", "Title"],
	["status", "Status"],
	["assignee", "Assignee"],
	["created", "Created"],
	["updated", "Last updated"],
];
const FIELDS: [FilterField, string, { id: string; name: string }[]][] = [
	["status", "Status", TASK_STATUSES.map((s) => ({ id: s.id, name: s.name }))],
	["priority", "Priority", PRIORITIES.map((p) => ({ id: p.id, name: p.name }))],
	["due", "Due date", DUE_BUCKETS.map((b) => ({ id: b.id, name: b.name }))],
	["labels", "Labels", LABELS.map((l) => ({ id: l.id, name: l.name }))],
];

export default function MyTasks() {
	const slug = useWorkspace();
	const t = useTasks(slug);
	const q = useQ();
	const onAccent = useThemeColor("accent-foreground");
	const accent = useThemeColor("accent");
	const [view, setViewState] = useState<ViewState>({
		...DEFAULT_VIEW,
		group: "none",
	});
	const setView = (patch: Partial<ViewState>) =>
		setViewState((v) => ({ ...v, ...patch }));
	const [shut, setShut] = useState<Record<string, boolean>>({
		completed: true,
	});
	const today = new Date();
	const days = (x: TaskItem) =>
		x.dueDate ? differenceInCalendarDays(parseISO(x.dueDate), today) : null;
	const iso = (n: number) =>
		format(new Date(today.getTime() + n * 86_400_000), "yyyy-MM-dd");
	const names = {
		assignee: (id: string | null) =>
			t.ws?.members.find((m) => m.id === id)?.name ?? "zzz",
		project: (id: string) => t.project(id)?.title ?? "",
	};
	// "manual" order means nothing across projects; mine sort by due date unless chosen
	const mine = applyView(
		t.tasks.filter((x) => x.assigneeIds.includes(t.meId)),
		view.sort.f === "manual" ? { ...view, sort: { f: "due", dir: 1 } } : view,
		names,
	);
	const groups: {
		key: string;
		name: string;
		icon: IconName;
		tone?: string;
		tasks: TaskItem[];
		set: Record<string, string>;
	}[] = [
		{
			key: "overdue",
			name: "Overdue",
			icon: "solar:alarm-linear",
			tone: q.red,
			tasks: mine.filter((x) => isOverdue(x)),
			set: {},
		},
		{
			key: "today",
			name: "Today",
			icon: "sun",
			tasks: mine.filter((x) => !isClosed(x.status) && days(x) === 0),
			set: { dueDate: iso(0) },
		},
		{
			key: "upcoming",
			name: "Upcoming",
			icon: "solar:calendar-linear",
			tasks: mine.filter(
				(x) =>
					!isClosed(x.status) && (days(x) === null || (days(x) as number) > 0),
			),
			set: { dueDate: iso(3) },
		},
		{
			key: "completed",
			name: "Completed",
			icon: "solar:check-circle-linear",
			tone: q.green,
			tasks: mine.filter((x) => x.status === "completed"),
			set: { status: "completed" },
		},
	];
	const sub = `${groups[1]?.tasks.length ?? 0} due today · ${groups[0]?.tasks.length ?? 0} overdue · ${groups[2]?.tasks.length ?? 0} upcoming`;
	const toggleFilter = (f: FilterField, id: string) => {
		const cur = view.filters.find((x) => x.f === f);
		const v = cur?.v.includes(id)
			? cur.v.filter((x) => x !== id)
			: [...(cur?.v ?? []), id];
		const rest = view.filters.filter((x) => x.f !== f);
		setView({
			filters: v.length ? [...rest, { f, op: "is", v } as Filter] : rest,
		});
	};

	const card = (x: TaskItem) => {
		const done = x.status === "completed";
		const p = t.project(x.projectId);
		const n = x.dueDate ? daysUntil(x.dueDate) : null;
		const dueTone = !x.dueDate
			? q.text3
			: isClosed(x.status)
				? undefined
				: (n as number) < 0
					? q.red
					: (n as number) <= 1
						? q.amber
						: undefined;
		return (
			<Pressable
				key={x.id}
				accessibilityRole="button"
				onPress={() => t.open(x)}
				className="gap-2 rounded-xl border border-border bg-surface px-3.5 py-3"
			>
				<View className="flex-row items-start gap-3">
					<Pressable
						accessibilityRole="checkbox"
						accessibilityState={{ checked: done, disabled: !t.canEdit(x) }}
						accessibilityLabel={`Complete ${x.name}`}
						disabled={!t.canEdit(x)}
						onPress={() => t.toggle(x)}
						hitSlop={8}
						className="mt-0.5 size-4 items-center justify-center rounded-full border"
						style={{
							borderColor: done ? q.done : q.borderStrong,
							backgroundColor: done ? q.done : undefined,
						}}
					>
						{done && <Icon name="tick" size={10} color="#fff" />}
					</Pressable>
					<Text className="min-w-0 flex-1 font-normal text-[14px] leading-5 text-foreground">
						<Text
							style={{ fontFamily: "PlexMono-Medium", color: q.text3 }}
							className="text-xs"
						>
							{x.key}
						</Text>
						{"  "}
						<Text className={done ? "text-muted line-through" : undefined}>
							{x.name}
						</Text>
					</Text>
				</View>
				<View className="flex-row flex-wrap items-center gap-x-4 gap-y-1.5 pl-7">
					<View className="flex-row items-center gap-1.5">
						<View
							className="size-2 rounded-sm"
							style={{ backgroundColor: projectColor(p?.color) }}
						/>
						<Text className="font-normal text-sm text-foreground">
							{p?.title}
						</Text>
					</View>
					<View className="flex-row items-center gap-1.5">
						<StatusIcon status={x.status} />
						<Text className="font-normal text-sm text-foreground">
							{taskStatus(x.status).name}
						</Text>
					</View>
					<View className="flex-row items-center gap-1.5">
						<PrIcon p={x.priority} />
						<Text className="font-normal text-sm text-foreground">
							{priority(x.priority).name}
						</Text>
					</View>
					<View className="flex-row items-center gap-1.5">
						<Icon
							name="solar:calendar-linear"
							size={13}
							color={dueTone === q.red ? q.red : q.text2}
						/>
						<Text
							className="font-normal text-sm text-foreground"
							style={dueTone ? { color: dueTone } : undefined}
						>
							{x.dueDate ? relDay(x.dueDate) : "Set date"}
						</Text>
					</View>
				</View>
			</Pressable>
		);
	};

	const sortName = SORTS.find(([k]) => k === view.sort.f)?.[1] ?? "Manual";
	return (
		<Page
			title="My Tasks"
			flush
			refreshing={t.refreshing}
			onRefresh={t.refresh}
		>
			<View className="gap-3 px-4 pt-5">
				<PageHead title="My Tasks" sub={t.ws ? sub : undefined}>
					<View className="flex-row items-center gap-2">
						<View
							className="flex-row rounded-lg p-0.5"
							style={{ backgroundColor: q.surface2 }}
						>
							{(
								[
									["list", "List", "solar:list-linear"],
									["calendar", "Calendar", "solar:calendar-linear"],
								] as const
							).map(([k, n, icon]) => (
								<Pressable
									key={k}
									accessibilityRole="tab"
									accessibilityState={{ selected: k === "list" }}
									// shortcut: the calendar view opens on the website until the app has it
									onPress={() =>
										k === "calendar" && openOnWebsite(`/w/${slug}/my-tasks`)
									}
									className={`h-8 flex-row items-center gap-1.5 rounded-md px-2.5 ${k === "list" ? "bg-surface" : ""}`}
								>
									<Icon
										name={icon}
										size={13}
										color={k === "list" ? undefined : q.text2}
									/>
									<Text
										className="font-medium text-sm text-foreground"
										style={k === "list" ? undefined : { color: q.text2 }}
									>
										{n}
									</Text>
								</Pressable>
							))}
						</View>
						<Button
							size="sm"
							onPress={() =>
								router.push({
									pathname: "/new-task",
									params: { assigneeId: t.meId },
								})
							}
						>
							<Icon name="hugeicons:plus-sign" size={13} color={onAccent} />
							<Button.Label>New task</Button.Label>
						</Button>
					</View>
				</PageHead>
				<View className="flex-row items-center gap-1.5 border-b border-border pb-3">
					<View className="h-9 min-w-0 flex-1 flex-row items-center gap-2 rounded-lg border border-border bg-surface px-2.5">
						<Icon name="solar:magnifer-linear" size={13} color={q.text3} />
						<TextInput
							accessibilityLabel="Search tasks"
							placeholder="Search tasks"
							placeholderTextColor={q.text3}
							value={view.q}
							onChangeText={(v) => setView({ q: v })}
							style={oneLine}
							className="h-full flex-1 font-normal text-sm text-foreground"
						/>
					</View>
					<PickPill
						label="Filter"
						width={300}
						className="h-9 flex-row items-center gap-1.5 rounded-lg px-2"
						pill={
							<>
								<Icon name="hugeicons:filter" size={14} color={q.text2} />
								<Text
									className="font-medium text-sm"
									style={{ color: q.text2 }}
								>
									Filter
								</Text>
								{!!view.filters.length && (
									<View
										className="rounded-md px-1.5"
										style={{ backgroundColor: `${accent}22` }}
									>
										<Text className="font-semibold text-xs text-accent">
											{view.filters.length}
										</Text>
									</View>
								)}
							</>
						}
						content={() => (
							<View className="gap-2.5 p-2">
								{FIELDS.map(([f, name, opts]) => (
									<View key={f} className="gap-1.5">
										<Text className="font-semibold text-xs uppercase tracking-[0.8px] text-muted">
											{name}
										</Text>
										<View className="flex-row flex-wrap gap-1.5">
											{opts.map((o) => {
												const on = !!view.filters
													.find((x) => x.f === f)
													?.v.includes(o.id);
												return (
													<Pressable
														key={o.id}
														accessibilityRole="checkbox"
														accessibilityState={{ checked: on }}
														onPress={() => toggleFilter(f, o.id)}
														className="h-7 flex-row items-center gap-1.5 rounded-md border px-2"
														style={{
															borderColor: on ? accent : q.borderStrong,
															backgroundColor: on ? `${accent}14` : undefined,
														}}
													>
														{f === "status" && (
															<StatusIcon status={o.id} size={12} />
														)}
														{f === "priority" && <PrIcon p={o.id} size={12} />}
														{f === "labels" && (
															<View
																className="size-1.5 rounded-full"
																style={{ backgroundColor: labelColor(q, o.id) }}
															/>
														)}
														<Text className="font-normal text-sm text-foreground">
															{o.name}
														</Text>
													</Pressable>
												);
											})}
										</View>
									</View>
								))}
								{!!view.filters.length && (
									<Pressable
										onPress={() => setView({ filters: [] })}
										className="self-start py-1"
									>
										<Text
											className="font-medium text-sm"
											style={{ color: q.red }}
										>
											Clear filters
										</Text>
									</Pressable>
								)}
							</View>
						)}
					/>
					<PickPill
						label="Sort"
						width={240}
						heading="Sort by"
						className="h-9 flex-row items-center gap-1.5 rounded-lg px-2"
						pill={
							<>
								<Icon
									name="solar:sort-vertical-linear"
									size={14}
									color={q.text2}
								/>
								<Text
									className="font-medium text-sm"
									style={{ color: q.text2 }}
								>
									{sortName}
								</Text>
							</>
						}
						items={[
							...SORTS.map(([k, n]) => ({
								id: k,
								name: n,
								on: view.sort.f === k,
							})),
							{
								id: "dir:1",
								name: "Ascending",
								on: view.sort.dir === 1,
								separator: true,
							},
							{ id: "dir:-1", name: "Descending", on: view.sort.dir === -1 },
						]}
						onPick={(id) =>
							id.startsWith("dir:")
								? setView({
										sort: { ...view.sort, dir: Number(id.slice(4)) as 1 | -1 },
									})
								: setView({ sort: { ...view.sort, f: id as SortField } })
						}
					/>
				</View>
			</View>
			{!t.ws ? (
				<View className="px-4 pt-4">
					{t.error ? (
						<Text className="font-normal text-sm text-danger">{t.error}</Text>
					) : (
						<SkeletonCards />
					)}
				</View>
			) : (
				groups.map((g) => {
					const closed = !!shut[g.key];
					return (
						<View key={g.key} className="mx-4 border-b border-border">
							<Pressable
								accessibilityRole="button"
								accessibilityState={{ expanded: !closed }}
								onPress={() => setShut((s) => ({ ...s, [g.key]: !closed }))}
								className="h-12 flex-row items-center gap-2.5 pl-6"
							>
								<Icon
									name={
										closed
											? "solar:alt-arrow-right-linear"
											: "solar:alt-arrow-down-linear"
									}
									size={13}
									color={q.text3}
								/>
								<Icon name={g.icon} size={14} color={g.tone ?? q.text2} />
								<Text className="font-semibold text-sm text-foreground">
									{g.name}
								</Text>
								<Text
									className="font-normal text-sm"
									style={{ color: q.text3 }}
								>
									{g.tasks.length}
								</Text>
							</Pressable>
							{!closed && (
								<View className="gap-2 border-t border-border pt-2">
									{g.tasks.map(card)}
									<Pressable
										accessibilityRole="button"
										onPress={() =>
											router.push({
												pathname: "/new-task",
												params: { assigneeId: t.meId, ...g.set },
											})
										}
										className="h-11 flex-row items-center gap-2.5 pl-6"
									>
										<Icon
											name="hugeicons:plus-sign"
											size={14}
											color={q.text3}
										/>
										<Text
											className="font-normal text-sm"
											style={{ color: q.text3 }}
										>
											Add task
										</Text>
									</Pressable>
								</View>
							)}
						</View>
					);
				})
			)}
		</Page>
	);
}
