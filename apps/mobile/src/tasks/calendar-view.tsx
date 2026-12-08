import {
	addDays,
	addMonths,
	addWeeks,
	differenceInCalendarDays,
	format,
	isSameDay,
	isSameMonth,
	parseISO,
	startOfMonth,
	startOfWeek,
} from "date-fns";
import { router } from "expo-router";
import { useThemeColor } from "heroui-native";
import { type ReactNode, useEffect, useState } from "react";
import { Modal, Pressable, ScrollView, Text, View } from "react-native";
import type { TaskItem } from "@zadaci/shared/graphql/operations";
import { Icon } from "@/icons";
import * as SecureStore from "@/lib/storage";
import { projectColor } from "@/workspace/parts";
import { Sheet } from "@/workspace/sheet";
import {
	Av,
	DateContent,
	PrIcon,
	StatusIcon,
	useQ,
} from "@/workspace/task-bits";
import { useTaskView } from "./context";
import { Refresh } from "@/workspace/refresh";

// The Calendar view (website components/tasks/calendar-view.tsx): tasks on their due dates by
// month or week. On a phone the month grid shows each day's tasks as dots and the chosen day's
// list sits under it; a long press on a task moves it to another day (its start date moves with
// it, as when dragging on the website).

const day = (d: Date) => format(d, "yyyy-MM-dd");
type Mode = "month" | "week";

/** Opens the new-task sheet, due that day (and in this project). */
const newTaskOn = (dueDate: string, projectId?: string) =>
	router.push({
		pathname: "/new-task",
		params: { dueDate, ...(projectId && { projectId }) },
	});

export function CalendarView({
	tasks,
	projectId,
	storageKey,
	weekStartsOn = 1,
}: {
	tasks: TaskItem[];
	/** a project's calendar: new tasks go there and the legend hides */
	projectId?: string;
	storageKey: string;
	weekStartsOn?: 0 | 1;
}) {
	const { canEdit, projects, project, refreshing, refresh } = useTaskView();
	const q = useQ();
	const accent = useThemeColor("accent");
	const onAccent = useThemeColor("accent-foreground");
	// a project's calendar needs edit rights there; the workspace one, any project you can edit
	const canAdd = projectId
		? canEdit(projectId)
		: projects.some((p) => canEdit(p.id));
	const [cursor, setCursor] = useState(() => new Date());
	const [picked, setPicked] = useState(() => new Date());
	const [mode, setMode] = useState<Mode>("month");
	const [moving, setMoving] = useState<TaskItem | null>(null);
	const key = `zadaci.cal.${storageKey}`;
	useEffect(() => {
		SecureStore.getItemAsync(key)
			.then((m) => (m === "week" || m === "month") && setMode(m))
			.catch(() => {});
	}, [key]);
	const pickMode = (m: Mode) => {
		setMode(m);
		void SecureStore.setItemAsync(key, m).catch(() => {});
	};
	const onDay = (d: Date) => tasks.filter((t) => t.dueDate === day(d));
	const step = (n: number) =>
		setCursor((c) => (mode === "month" ? addMonths(c, n) : addWeeks(c, n)));
	const today = new Date();

	let label: string;
	let body: ReactNode;
	if (mode === "month") {
		label = format(cursor, "MMMM yyyy");
		const start = startOfWeek(startOfMonth(cursor), { weekStartsOn });
		const cells = Array.from({ length: 42 }, (_, i) => addDays(start, i));
		const shown =
			cells[35] && !isSameMonth(cells[35], cursor) ? cells.slice(0, 35) : cells;
		const items = onDay(picked);
		body = (
			<>
				<View className="flex-row">
					{shown.slice(0, 7).map((d) => (
						<Text
							key={d.toISOString()}
							className="flex-1 py-1.5 text-center font-medium text-xs"
							style={{ color: q.text3 }}
						>
							{format(d, "EEE")}
						</Text>
					))}
				</View>
				<View className="flex-row flex-wrap border-t border-l border-border">
					{shown.map((d) => {
						const list = onDay(d);
						const sel = isSameDay(d, picked);
						const now = isSameDay(d, today);
						const out = !isSameMonth(d, cursor);
						return (
							<Pressable
								key={d.toISOString()}
								accessibilityRole="button"
								accessibilityState={{ selected: sel }}
								accessibilityLabel={`${format(d, "EEEE, MMMM d")}, ${list.length} task${list.length === 1 ? "" : "s"}`}
								onPress={() => setPicked(d)}
								className="h-[62px] gap-1 border-r border-b border-border p-1"
								style={{
									width: `${100 / 7}%`,
									backgroundColor: sel ? `${accent}14` : undefined,
								}}
							>
								<View
									className="size-6 items-center justify-center self-center rounded-full"
									style={{ backgroundColor: now ? accent : undefined }}
								>
									<Text
										className="font-medium text-xs"
										style={{
											color: now ? onAccent : out ? q.text3 : q.text2,
											opacity: out && !now ? 0.6 : 1,
										}}
									>
										{format(d, "d")}
									</Text>
								</View>
								<View className="flex-row flex-wrap justify-center gap-[3px]">
									{list.slice(0, 3).map((t) => (
										<View
											key={t.id}
											className="size-1.5 rounded-full"
											style={{
												backgroundColor: projectColor(
													project(t.projectId)?.color,
												),
												opacity: t.status === "completed" ? 0.4 : 1,
											}}
										/>
									))}
								</View>
								{list.length > 3 && (
									<Text
										className="text-center font-medium text-[10px]"
										style={{ color: q.text3 }}
									>
										+{list.length - 3} more
									</Text>
								)}
							</Pressable>
						);
					})}
				</View>
				<View className="mt-4 gap-1">
					<View className="flex-row items-center gap-2 pb-1">
						<Text className="flex-1 font-semibold text-sm text-foreground">
							{format(picked, "EEEE, MMM d")}
						</Text>
						{canAdd && (
							<AddButton onPress={() => newTaskOn(day(picked), projectId)} />
						)}
					</View>
					{items.length ? (
						items.map((t) => (
							<TaskRow
								key={t.id}
								t={t}
								showProject={!projectId}
								onMove={setMoving}
							/>
						))
					) : (
						<Pressable
							accessibilityRole={canAdd ? "button" : undefined}
							disabled={!canAdd}
							onPress={() => newTaskOn(day(picked), projectId)}
							className="rounded-lg border border-dashed border-border px-3 py-3"
						>
							<Text className="font-normal text-sm" style={{ color: q.text3 }}>
								{canAdd ? "No tasks. Tap to add one due this day." : "No tasks"}
							</Text>
						</Pressable>
					)}
				</View>
			</>
		);
	} else {
		const start = startOfWeek(cursor, { weekStartsOn });
		const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
		const first = days[0] as Date;
		const last = days[6] as Date;
		label = `${format(first, "MMM d")} – ${format(last, "MMM d")}, ${format(last, "yyyy")}`;
		body = (
			<View className="gap-3">
				{days.map((d) => {
					const items = onDay(d);
					const now = isSameDay(d, today);
					return (
						<View
							key={d.toISOString()}
							className="overflow-hidden rounded-xl border border-border bg-surface"
						>
							<View className="flex-row items-center gap-2 border-b border-border px-3 py-2">
								<Text
									className="font-semibold text-base"
									style={{ color: now ? accent : q.text2 }}
								>
									{format(d, "d")}
								</Text>
								<Text
									className="flex-1 font-normal text-xs"
									style={{ color: q.text3 }}
								>
									{format(d, "EEE")}
								</Text>
								{canAdd && (
									<AddButton onPress={() => newTaskOn(day(d), projectId)} />
								)}
							</View>
							<View className="px-2 py-1">
								{items.length ? (
									items.map((t) => (
										<TaskRow
											key={t.id}
											t={t}
											showProject={!projectId}
											onMove={setMoving}
										/>
									))
								) : (
									<Text
										className="px-1 py-1.5 font-normal text-xs"
										style={{ color: q.text3 }}
									>
										No tasks
									</Text>
								)}
							</View>
						</View>
					);
				})}
			</View>
		);
	}

	const legend = projectId
		? []
		: [...new Set(tasks.map((t) => t.projectId))]
				.map((id) => project(id))
				.filter((p) => !!p);

	return (
		<ScrollView
			contentContainerClassName="px-4 pt-3 pb-10"
			refreshControl={
				<Refresh
					refreshing={refreshing}
					onRefresh={() => void refresh()}
					tintColor={accent}
					colors={[accent]}
				/>
			}
		>
			<View className="mb-3 flex-row items-center gap-1.5">
				<Pressable
					accessibilityRole="button"
					onPress={() => {
						setCursor(new Date());
						setPicked(new Date());
					}}
					className="h-8 justify-center rounded-lg border border-border px-2.5"
				>
					<Text className="font-medium text-sm text-foreground">Today</Text>
				</Pressable>
				<Pressable
					accessibilityRole="button"
					accessibilityLabel="Previous"
					onPress={() => step(-1)}
					className="size-8 items-center justify-center"
				>
					<Icon name="solar:alt-arrow-left-linear" size={16} color={q.text2} />
				</Pressable>
				<Pressable
					accessibilityRole="button"
					accessibilityLabel="Next"
					onPress={() => step(1)}
					className="size-8 items-center justify-center"
				>
					<Icon name="solar:alt-arrow-right-linear" size={16} color={q.text2} />
				</Pressable>
				<Text
					accessibilityLiveRegion="polite"
					numberOfLines={1}
					className="min-w-0 flex-1 font-semibold text-sm text-foreground"
				>
					{label}
				</Text>
				<View
					className="flex-row rounded-lg p-0.5"
					style={{ backgroundColor: q.surface2 }}
				>
					{(["month", "week"] as const).map((m) => (
						<Pressable
							key={m}
							accessibilityRole="tab"
							accessibilityState={{ selected: mode === m }}
							onPress={() => pickMode(m)}
							className={`h-7 justify-center rounded-md px-2.5 ${mode === m ? "bg-surface" : ""}`}
						>
							<Text
								className="font-medium text-xs text-foreground"
								style={mode === m ? undefined : { color: q.text2 }}
							>
								{m === "month" ? "Month" : "Week"}
							</Text>
						</Pressable>
					))}
				</View>
			</View>
			{legend.length > 1 && (
				<View className="mb-3 flex-row flex-wrap gap-x-3 gap-y-1">
					{legend.slice(0, 5).map((p) => (
						<View key={p.id} className="flex-row items-center gap-1">
							<View
								className="size-2 rounded-full"
								style={{ backgroundColor: projectColor(p.color) }}
							/>
							<Text className="font-normal text-xs" style={{ color: q.text2 }}>
								{p.title}
							</Text>
						</View>
					))}
				</View>
			)}
			<UnscheduledTray
				tasks={tasks.filter((t) => !t.dueDate && t.status !== "completed")}
				hint="Long-press one to schedule it."
				item={(t) => (
					<TaskRow
						key={t.id}
						t={t}
						showProject={!projectId}
						onMove={setMoving}
					/>
				)}
			/>
			{body}
			{moving && <MoveSheet t={moving} onClose={() => setMoving(null)} />}
		</ScrollView>
	);
}

function AddButton({ onPress }: { onPress: () => void }) {
	const q = useQ();
	return (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel="Add task"
			onPress={onPress}
			hitSlop={6}
			className="size-7 items-center justify-center rounded-md"
		>
			<Icon name="hugeicons:plus-sign" size={14} color={q.text2} />
		</Pressable>
	);
}

/**
 * Open tasks with no date, which a calendar or timeline can't place: listed so they don't
 * silently disappear, folded away when there are many.
 */
export function UnscheduledTray({
	tasks,
	hint,
	item,
}: {
	tasks: TaskItem[];
	hint: string;
	item: (t: TaskItem) => ReactNode;
}) {
	const q = useQ();
	const [open, setOpen] = useState(tasks.length <= 12);
	if (!tasks.length) return null;
	return (
		<View className="mb-4 rounded-xl border border-border bg-surface">
			<Pressable
				accessibilityRole="button"
				accessibilityState={{ expanded: open }}
				onPress={() => setOpen(!open)}
				className="flex-row items-center gap-1.5 px-3 py-2.5"
			>
				<Icon
					name={
						open
							? "solar:alt-arrow-down-linear"
							: "solar:alt-arrow-right-linear"
					}
					size={13}
					color={q.text2}
				/>
				<Text className="font-semibold text-sm text-foreground">
					Unscheduled
				</Text>
				<Text className="font-normal text-sm" style={{ color: q.text3 }}>
					· {tasks.length}
				</Text>
			</Pressable>
			{open && (
				<View className="px-2 pb-2">
					<Text
						className="px-1 pb-1 font-normal text-xs"
						style={{ color: q.text3 }}
					>
						{hint}
					</Text>
					{tasks.map(item)}
				</View>
			)}
		</View>
	);
}

/** A task in a day's list: tap opens it, a long press moves it to another day. */
function TaskRow({
	t,
	showProject,
	onMove,
}: {
	t: TaskItem;
	showProject: boolean;
	onMove: (t: TaskItem) => void;
}) {
	const { openTask, project, member, canEdit } = useTaskView();
	const q = useQ();
	const m = member(t.assigneeId);
	const done = t.status === "completed";
	const editable = canEdit(t.projectId);
	return (
		<Pressable
			accessibilityRole="button"
			accessibilityHint={
				editable ? "Long press to move it to another day" : undefined
			}
			onPress={() => openTask(t.id)}
			onLongPress={editable ? () => onMove(t) : undefined}
			className="min-h-[38px] flex-row items-center gap-2.5 rounded-lg px-1.5 py-2"
		>
			<StatusIcon status={t.status} size={13} />
			{showProject && (
				<View
					className="size-2 rounded-full"
					style={{ backgroundColor: projectColor(project(t.projectId)?.color) }}
				/>
			)}
			<Text
				numberOfLines={1}
				className={`min-w-0 flex-1 font-normal text-sm ${done ? "line-through" : "text-foreground"}`}
				style={done ? { color: q.text3 } : undefined}
			>
				{t.name}
			</Text>
			<PrIcon p={t.priority} size={12} />
			{m && <Av name={m.name} image={m.image} size={18} />}
		</Pressable>
	);
}

/**
 * "Move to another day": the new due date, with the start date moved by the same amount so the
 * task keeps its length (as dragging on the website's calendar does).
 */
export function MoveSheet({
	t,
	onClose,
}: {
	t: TaskItem;
	onClose: () => void;
}) {
	const { update } = useTaskView();
	return (
		<Modal transparent animationType="none" onRequestClose={onClose}>
			<Sheet title={`Move “${t.name}”`} onClose={onClose}>
				<View className="items-center px-4 pb-2">
					<DateContent
						value={t.dueDate}
						close={onClose}
						onPick={(to) => {
							if (to === t.dueDate) return;
							const len =
								to && t.startDate && t.dueDate
									? differenceInCalendarDays(
											parseISO(t.dueDate),
											parseISO(t.startDate),
										)
									: null;
							void update(t, {
								dueDate: to,
								...(len !== null &&
									to && { startDate: day(addDays(parseISO(to), -len)) }),
							});
						}}
					/>
				</View>
			</Sheet>
		</Modal>
	);
}
