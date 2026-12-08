import {
	addDays,
	differenceInCalendarDays,
	format,
	isSameDay,
	parseISO,
	startOfWeek,
} from "date-fns";
import { Button, useThemeColor } from "heroui-native";
import {
	type ComponentRef,
	type ReactNode,
	useEffect,
	useRef,
	useState,
} from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import type { TaskItem } from "@zadaci/shared/graphql/operations";
import { type GroupBy, groupTasks } from "@zadaci/shared/lib/view-engine";
import { Icon } from "@/icons";
import * as SecureStore from "@/lib/storage";
import { Empty, projectColor } from "@/workspace/parts";
import {
	Av,
	PickPill,
	PillText,
	StatusIcon,
	useQ,
} from "@/workspace/task-bits";
import { MoveSheet, UnscheduledTray } from "./calendar-view";
import { useTaskView } from "./context";
import { Refresh } from "@/workspace/refresh";

// The Timeline view (website components/tasks/timeline-view.tsx): a Gantt chart of tasks with
// dates, dependency arrows and milestones. Names on the left, the chart scrolls sideways; a tap
// opens a task and a long press moves its dates (dragging bars, on the website).

export type Zoom = "week" | "month";
export type TimelineState = { zoom: Zoom; group: GroupBy };
type Milestone = {
	id: string;
	name: string;
	date: string;
	color?: string | null;
	project?: string;
};

const ROW = 36;
const LEFT = 150;
const iso = (d: Date) => format(d, "yyyy-MM-dd");
const STATUS_TONE = {
	idea: "backlog",
	todo: "todo",
	in_progress: "progress",
	in_review: "review",
	completed: "done",
} as const;

/** How far along a task is: done, its subtasks, else its status (as the website). */
const progress = (t: TaskItem) => {
	if (t.status === "completed") return 100;
	if (t.subtaskCount) return Math.round((t.subtaskDone / t.subtaskCount) * 100);
	return { idea: 0, todo: 5, in_progress: 45, in_review: 80 }[t.status] ?? 0;
};

/** The timeline's zoom and grouping, remembered per project on this phone. */
export function useTimelineState(key: string, defaultGroup: GroupBy) {
	const storage = `zadaci.tl.${key}`;
	const [state, setState] = useState<TimelineState>({
		zoom: "week",
		group: defaultGroup,
	});
	useEffect(() => {
		SecureStore.getItemAsync(storage)
			.then(
				(saved) => saved && setState((s) => ({ ...s, ...JSON.parse(saved) })),
			)
			.catch(() => {});
	}, [storage]);
	const update = (patch: Partial<TimelineState>) =>
		setState((s) => {
			const next = { ...s, ...patch };
			void SecureStore.setItemAsync(storage, JSON.stringify(next)).catch(
				() => {},
			);
			return next;
		});
	return [state, update] as const;
}

const GROUPS: [GroupBy, string][] = [
	["status", "Group: Status"],
	["assignee", "Group: Assignee"],
	["project", "Group: Project"],
	["none", "No grouping"],
];

/** Zoom, grouping and "Today", for the toolbar. */
export function TimelineControls({
	state,
	setState,
	onToday,
}: {
	state: TimelineState;
	setState: (patch: Partial<TimelineState>) => void;
	onToday: () => void;
}) {
	const q = useQ();
	return (
		<View className="flex-row items-center gap-1.5">
			<View
				className="flex-row rounded-lg p-0.5"
				style={{ backgroundColor: q.surface2 }}
			>
				{(
					[
						["week", "Weeks"],
						["month", "Months"],
					] as const
				).map(([k, n]) => (
					<Pressable
						key={k}
						accessibilityRole="tab"
						accessibilityState={{ selected: state.zoom === k }}
						onPress={() => setState({ zoom: k })}
						className={`h-7 justify-center rounded-md px-2.5 ${state.zoom === k ? "bg-surface" : ""}`}
					>
						<Text
							className="font-medium text-xs text-foreground"
							style={state.zoom === k ? undefined : { color: q.text2 }}
						>
							{n}
						</Text>
					</Pressable>
				))}
			</View>
			<PickPill
				label="Group by"
				pill={
					<PillText>
						{GROUPS.find(([k]) => k === state.group)?.[1] ?? "Group"}
					</PillText>
				}
				items={GROUPS.map(([k, n]) => ({
					id: k,
					name: n,
					on: k === state.group,
				}))}
				onPick={(id) => setState({ group: id as GroupBy })}
			/>
			<Pressable
				accessibilityRole="button"
				onPress={onToday}
				className="h-8 flex-row items-center gap-1 px-1.5"
			>
				<Icon name="solar:target-linear" size={14} color={q.text2} />
				<Text className="font-medium text-sm" style={{ color: q.text2 }}>
					Today
				</Text>
			</Pressable>
		</View>
	);
}

export function TimelineView({
	tasks,
	milestones,
	zoom,
	group,
	project,
	todayTick,
	onNew,
}: {
	tasks: TaskItem[];
	milestones: Milestone[];
	zoom: Zoom;
	group: GroupBy;
	/** a project's timeline (grouping by project falls back to status) */
	project?: string;
	/** bump to scroll back to today */
	todayTick: number;
	onNew?: () => void;
}) {
	const {
		members,
		projects,
		canEdit,
		openTask,
		member,
		project: projectOf,
		refreshing,
		refresh,
	} = useTaskView();
	const q = useQ();
	const accent = useThemeColor("accent");
	const onAccent = useThemeColor("accent-foreground");
	const right = useRef<ComponentRef<typeof ScrollView>>(null);
	const [moving, setMoving] = useState<TaskItem | null>(null);
	const today = new Date();
	const dw = zoom === "week" ? 32 : 11;
	const start = startOfWeek(addDays(today, zoom === "week" ? -21 : -56), {
		weekStartsOn: 1,
	});
	const nDays = zoom === "week" ? 7 * 13 : 7 * 34;
	const dayX = (d: string) => differenceInCalendarDays(parseISO(d), start) * dw;
	const by = group === "project" && project ? "status" : group;
	const groups = groupTasks(
		tasks.filter((t) => t.dueDate),
		by,
		{ members, projects },
	).filter((g) => g.tasks.length);

	type Row =
		| { type: "ms" }
		| { type: "g"; name: string; n: number; status?: string }
		| { type: "t"; t: TaskItem };
	const rows: Row[] = [];
	if (milestones.length) rows.push({ type: "ms" });
	for (const g of groups) {
		if (by !== "none")
			rows.push({
				type: "g",
				name: g.name,
				n: g.tasks.length,
				status: g.set.status as string | undefined,
			});
		for (const t of [...g.tasks].sort((a, b) =>
			(a.startDate ?? a.dueDate ?? "") > (b.startDate ?? b.dueDate ?? "")
				? 1
				: -1,
		))
			rows.push({ type: "t", t });
	}
	const H = rows.length * ROW;
	const W = nDays * dw;
	const rowY = new Map<string, number>();
	rows.forEach((r, i) => {
		if (r.type === "t") rowY.set(r.t.id, i * ROW + ROW / 2);
	});
	const todayX = differenceInCalendarDays(today, start) * dw;
	const rowKey = (r: Row) =>
		r.type === "t" ? r.t.id : r.type === "g" ? `g:${r.name}` : "ms";
	const hasRows = rows.length > 0;

	// open at today, and again when "Today" is pressed or the zoom changes
	// oxlint-disable-next-line react-hooks/exhaustive-deps -- todayTick is the trigger, not a value used
	useEffect(() => {
		const id = setTimeout(
			() =>
				right.current?.scrollTo({
					x: Math.max(0, todayX - 120),
					animated: true,
				}),
			60,
		);
		return () => clearTimeout(id);
	}, [todayX, todayTick, hasRows]);

	const tray = (
		<UnscheduledTray
			tasks={tasks.filter((t) => !t.dueDate && t.status !== "completed")}
			hint="Give one a due date to place it on the timeline."
			item={(t) => (
				<Pressable
					key={t.id}
					accessibilityRole="button"
					onPress={() => openTask(t.id)}
					onLongPress={canEdit(t.projectId) ? () => setMoving(t) : undefined}
					className="flex-row items-center gap-2 rounded-lg px-1.5 py-2"
				>
					<View
						className="size-2 rounded-full"
						style={{
							backgroundColor: projectColor(projectOf(t.projectId)?.color),
						}}
					/>
					<Text
						numberOfLines={1}
						className="flex-1 font-normal text-sm text-foreground"
					>
						{t.name}
					</Text>
				</Pressable>
			)}
		/>
	);

	const refreshControl = (
		<Refresh
			refreshing={refreshing}
			onRefresh={() => void refresh()}
			tintColor={accent}
			colors={[accent]}
		/>
	);

	if (!rows.length)
		return (
			<ScrollView
				contentContainerClassName="px-4 pt-3 pb-10"
				refreshControl={refreshControl}
			>
				{tray}
				<Empty
					icon="hugeicons:chart-gantt"
					title="Nothing on the timeline"
					hint="Give tasks a start and due date to see them here."
				/>
				{onNew && (
					<View className="items-center">
						<Button size="sm" onPress={onNew}>
							<Icon name="hugeicons:plus-sign" size={13} color={onAccent} />
							<Button.Label>New task</Button.Label>
						</Button>
					</View>
				)}
				{moving && <MoveSheet t={moving} onClose={() => setMoving(null)} />}
			</ScrollView>
		);

	const months: { d: Date; n: number }[] = [];
	for (let i = 0; i < nDays; i++) {
		const d = addDays(start, i);
		const last = months[months.length - 1];
		if (!last || last.d.getMonth() !== d.getMonth()) months.push({ d, n: 1 });
		else last.n++;
	}
	const span = (t: TaskItem) => {
		const due = t.dueDate as string;
		const s = t.startDate && t.startDate <= due ? t.startDate : due;
		return {
			x: dayX(s),
			w: Math.max(
				dw,
				(differenceInCalendarDays(parseISO(due), parseISO(s)) + 1) * dw,
			),
		};
	};
	const head = "h-11 border-b border-border";

	return (
		<ScrollView
			contentContainerClassName="pb-10"
			refreshControl={refreshControl}
		>
			<View className="px-4 pt-3">{tray}</View>
			<View className="flex-row border-t border-border">
				{/* the names, fixed on the left */}
				<View style={{ width: LEFT }} className="border-r border-border">
					<View className={`${head} justify-end px-3 pb-1.5`}>
						<Text className="font-medium text-xs" style={{ color: q.text3 }}>
							Task
						</Text>
					</View>
					{rows.map((r) => {
						if (r.type !== "t")
							return (
								<View
									key={rowKey(r)}
									className="flex-row items-center gap-1.5 px-3"
									style={{ height: ROW, backgroundColor: q.surface2 }}
								>
									{r.type === "ms" ? (
										<Icon
											name="hugeicons:diamond-01"
											size={12}
											color={q.text2}
										/>
									) : (
										r.status && <StatusIcon status={r.status} size={12} />
									)}
									<Text
										numberOfLines={1}
										className="flex-shrink font-semibold text-xs text-foreground"
									>
										{r.type === "ms" ? "Milestones" : r.name}
									</Text>
									<Text
										className="font-medium text-xs"
										style={{ color: q.text3 }}
									>
										{r.type === "ms" ? milestones.length : r.n}
									</Text>
								</View>
							);
						const m = member(r.t.assigneeId);
						const done = r.t.status === "completed";
						return (
							<Pressable
								key={r.t.id}
								accessibilityRole="button"
								onPress={() => openTask(r.t.id)}
								className="flex-row items-center gap-1.5 border-b px-3"
								style={{ height: ROW, borderColor: q.divider }}
							>
								<StatusIcon status={r.t.status} size={12} />
								<Text
									numberOfLines={1}
									className="flex-1 font-normal text-xs text-foreground"
									style={done ? { color: q.text3 } : undefined}
								>
									{r.t.name}
								</Text>
								{m && <Av name={m.name} image={m.image} size={16} />}
							</Pressable>
						);
					})}
				</View>

				{/* the chart; shortcut: its date header scrolls away vertically, make it sticky if long timelines need it */}
				<ScrollView
					ref={right}
					horizontal
					showsHorizontalScrollIndicator={false}
				>
					<View style={{ width: W }}>
						<View className={head}>
							<View className="h-[22px] flex-row">
								{months.map((m) => (
									<View
										key={m.d.toISOString()}
										className="justify-center border-l border-border px-1.5"
										style={{ width: m.n * dw }}
									>
										<Text
											numberOfLines={1}
											className="font-semibold text-[11px] text-foreground"
										>
											{format(m.d, "MMMM yyyy")}
										</Text>
									</View>
								))}
							</View>
							<View className="h-[22px] flex-row">
								{zoom === "week"
									? Array.from({ length: nDays }, (_, i) => {
											const d = addDays(start, i);
											const now = isSameDay(d, today);
											return (
												<Text
													key={iso(d)}
													className="text-center font-normal text-[10px]"
													style={{
														width: dw,
														color: now ? accent : q.text3,
														fontWeight: now ? "700" : undefined,
													}}
												>
													{format(d, "d")}
												</Text>
											);
										})
									: Array.from({ length: nDays / 7 }, (_, i) => {
											const d = addDays(start, i * 7);
											return (
												<Text
													key={iso(d)}
													numberOfLines={1}
													className="px-1 font-normal text-[10px]"
													style={{ width: dw * 7, color: q.text3 }}
												>
													{format(d, "MMM d")}
												</Text>
											);
										})}
							</View>
						</View>

						<View style={{ width: W, height: H }}>
							{zoom === "week" &&
								Array.from({ length: nDays }, (_, i) => {
									const d = addDays(start, i);
									return d.getDay() === 0 || d.getDay() === 6 ? (
										<View
											key={iso(d)}
											className="absolute top-0"
											style={{
												left: i * dw,
												width: dw,
												height: H,
												backgroundColor: q.surface2,
											}}
										/>
									) : null;
								})}
							{Array.from({ length: nDays / 7 }, (_, i) => (
								<View
									// oxlint-disable-next-line react/no-array-index-key -- week gridlines by position
									key={i}
									className="absolute top-0 w-px"
									style={{
										left: i * 7 * dw,
										height: H,
										backgroundColor: q.divider,
									}}
								/>
							))}
							{rows.map((r, i) => (
								<View
									key={`bg:${rowKey(r)}`}
									className="absolute right-0 left-0 border-b"
									style={{
										top: i * ROW,
										height: ROW,
										borderColor: q.divider,
										backgroundColor:
											r.type === "g" ? `${q.surface2}cc` : undefined,
									}}
								/>
							))}
							<View
								accessibilityLabel="Today"
								className="absolute top-0 w-0.5"
								style={{
									left: todayX + dw / 2,
									height: H,
									backgroundColor: accent,
								}}
							/>
							<Svg
								width={W}
								height={H}
								style={{ position: "absolute", left: 0, top: 0 }}
								pointerEvents="none"
							>
								{tasks.flatMap((t) =>
									t.dependsOn
										.filter((d) => rowY.has(d) && rowY.has(t.id))
										.map((d) => {
											const a = tasks.find((x) => x.id === d);
											if (!a?.dueDate || !t.dueDate) return null;
											const x1 = dayX(a.dueDate) + dw;
											const y1 = rowY.get(d) as number;
											const x2 = span(t).x;
											const y2 = rowY.get(t.id) as number;
											const mx = Math.max(x1 + 10, x2 - 10);
											return [
												<Path
													key={`${d}-${t.id}`}
													d={`M${x1} ${y1} C ${mx} ${y1}, ${Math.min(x1 + 10, x2 - 10)} ${y2}, ${x2 - 1} ${y2}`}
													fill="none"
													stroke={q.text3}
													strokeWidth={1.3}
													strokeDasharray={x2 < x1 ? "3 3" : undefined}
												/>,
												<Path
													key={`${d}-${t.id}-head`}
													d={`M${x2 - 6} ${y2 - 3.5} L${x2 - 1} ${y2} L${x2 - 6} ${y2 + 3.5}`}
													fill="none"
													stroke={q.text3}
													strokeWidth={1.3}
													strokeLinecap="round"
													strokeLinejoin="round"
												/>,
											];
										}),
								)}
							</Svg>
							{rows.map((r, i) => {
								const y = i * ROW;
								if (r.type === "ms")
									return (
										<MilestoneLane
											key="ms"
											milestones={milestones}
											dayX={dayX}
											dw={dw}
											y={y}
										/>
									);
								if (r.type !== "t") return null;
								const t = r.t;
								const { x, w } = span(t);
								const color =
									by === "status" || by === "none"
										? projectColor(projectOf(t.projectId)?.color)
										: q[
												STATUS_TONE[t.status as keyof typeof STATUS_TONE] ??
													"todo"
											];
								const m = member(t.assigneeId);
								const done = t.status === "completed";
								return (
									<Bar
										key={t.id}
										x={x}
										y={y}
										w={w}
										color={color}
										done={done}
										label={
											t.startDate
												? `${t.name}, ${format(parseISO(t.startDate), "MMM d")} to ${format(parseISO(t.dueDate as string), "MMM d")}`
												: `${t.name}, due ${format(parseISO(t.dueDate as string), "MMM d")}`
										}
										pct={progress(t)}
										onOpen={() => openTask(t.id)}
										onMove={
											canEdit(t.projectId) ? () => setMoving(t) : undefined
										}
									>
										{w > 110 ? (
											<>
												{m && <Av name={m.name} image={m.image} size={14} />}
												<Text
													numberOfLines={1}
													className="flex-1 font-medium text-[11px] text-foreground"
												>
													{t.name}
												</Text>
											</>
										) : null}
									</Bar>
								);
							})}
							{rows.map((r, i) =>
								r.type === "t" && span(r.t).w <= 110 ? (
									<Text
										key={`l-${r.t.id}`}
										numberOfLines={1}
										className="absolute font-normal text-[11px]"
										style={{
											left: span(r.t).x + span(r.t).w + 6,
											top: i * ROW + 10,
											maxWidth: 180,
											color: q.text2,
										}}
									>
										{r.t.name}
									</Text>
								) : null,
							)}
						</View>
					</View>
				</ScrollView>
			</View>
			{moving && <MoveSheet t={moving} onClose={() => setMoving(null)} />}
		</ScrollView>
	);
}

/** A task's bar: tap opens the task, a long press moves its dates. */
function Bar({
	x,
	y,
	w,
	color,
	done,
	label,
	pct,
	onOpen,
	onMove,
	children,
}: {
	x: number;
	y: number;
	w: number;
	color: string;
	done: boolean;
	label: string;
	pct: number;
	onOpen: () => void;
	onMove?: () => void;
	children: ReactNode;
}) {
	return (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={label}
			accessibilityHint={onMove ? "Long press to move its dates" : undefined}
			onPress={onOpen}
			onLongPress={onMove}
			className="absolute flex-row items-center gap-1 overflow-hidden rounded-md border px-1.5"
			style={{
				left: x,
				top: y + 7,
				width: w,
				height: ROW - 14,
				borderColor: color,
				backgroundColor: `${color}33`,
				opacity: done ? 0.6 : 1,
			}}
		>
			<View
				className="absolute top-0 bottom-0 left-0"
				style={{ width: `${pct}%`, backgroundColor: `${color}55` }}
			/>
			{children}
		</Pressable>
	);
}

/**
 * One diamond per date (same-day milestones merge); each label only uses the room up to the
 * next diamond, and cramped ones show just the diamond.
 */
function MilestoneLane({
	milestones,
	dayX,
	dw,
	y,
}: {
	milestones: Milestone[];
	dayX: (day: string) => number;
	dw: number;
	y: number;
}) {
	const q = useQ();
	const accent = useThemeColor("accent");
	const byDate = new Map<string, Milestone[]>();
	for (const m of milestones)
		byDate.set(m.date, [...(byDate.get(m.date) ?? []), m]);
	const pts = [...byDate.entries()]
		.sort(([a], [b]) => (a > b ? 1 : -1))
		.map(([date, list]) => ({ date, list, x: dayX(date) + dw / 2 }));
	return (
		<>
			{pts.map((pt, i) => {
				const next = pts[i + 1];
				const room = (next ? next.x : Number.POSITIVE_INFINITY) - pt.x - 24;
				const first = pt.list[0] as Milestone;
				const name =
					first.name + (pt.list.length > 1 ? ` +${pt.list.length - 1}` : "");
				const tip = `${pt.list.map((m) => m.name).join(", ")}, ${format(parseISO(pt.date), "MMM d")}`;
				return (
					<View
						key={pt.date}
						accessibilityRole="image"
						accessibilityLabel={`Milestone: ${tip}`}
						className="absolute flex-row items-center gap-1.5"
						style={{ left: pt.x - 6, top: y + 12 }}
					>
						<View
							className="size-2.5 rounded-[2px]"
							style={{
								backgroundColor: first.color ?? accent,
								transform: [{ rotate: "45deg" }],
							}}
						/>
						{room >= 28 && (
							<Text
								numberOfLines={1}
								className="font-medium text-[11px]"
								style={{
									color: q.text2,
									maxWidth: Number.isFinite(room) ? Math.round(room) : 220,
								}}
							>
								{name}
							</Text>
						)}
					</View>
				);
			})}
		</>
	);
}
