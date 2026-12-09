import { Button, useThemeColor } from "heroui-native";
import { type ComponentRef, useEffect, useRef, useState } from "react";
import {
	Pressable,
	ScrollView,
	Text,
	TextInput,
	useWindowDimensions,
	View,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
	runOnJS,
	type SharedValue,
	useAnimatedStyle,
	useSharedValue,
} from "react-native-reanimated";
import type { TaskItem } from "@zadaci/shared/graphql/operations";
import {
	isClosed,
	PRIORITIES,
	priority,
	TASK_STATUSES,
} from "@zadaci/shared/lib/tasks";
import { daysUntil, relDay } from "@zadaci/shared/lib/time";
import {
	type Group,
	groupTasks,
	planDrop,
	type ViewState,
} from "@zadaci/shared/lib/view-engine";
import { useLabels } from "@/lib/labels";
import { Icon } from "@/icons";
import * as SecureStore from "@/lib/storage";
import { projectColor } from "@/workspace/parts";
import {
	Av,
	DateContent,
	labelColor,
	noOutline,
	PickPill,
	PrIcon,
	StatusIcon,
	useQ,
} from "@/workspace/task-bits";
import { useTaskView } from "./context";
import { Refresh } from "@/workspace/refresh";

// The Board view (the website's tasks/board-view.tsx): one column per status, side by side and
// scrolled sideways on a phone. Hold a card to drag it to another column or place; its … menu
// moves it too.

const GAP = 10;
const PAD = 12;

type Layouts = {
	/** each column's body top, from the board's top */
	bodyY: Record<string, number>;
	/** how far each column has scrolled */
	scrollY: Record<string, number>;
	/** each card's top and height inside its column */
	cards: Record<string, Record<string, { y: number; h: number }>>;
};

export function BoardView({
	tasks,
	projectId,
	showProject,
	storageKey,
	sort,
}: {
	/** already filtered and searched by the toolbar */
	tasks: TaskItem[];
	/** the toolbar's sort: a drop only sets the order in manual order */
	sort: ViewState["sort"];
	/** where new cards go */
	projectId?: string;
	/** show each card's project dot (cross-project boards) */
	showProject?: boolean;
	storageKey: string;
}) {
	const { update } = useTaskView();
	const { width } = useWindowDimensions();
	const colW = Math.min(Math.round(width * 0.85), 320);
	const [collapsed, setCollapsed] = useCollapsed(storageKey);
	// columns keep the toolbar's sort (manual order unless another is picked)
	const columns = groupTasks(tasks, "status");

	// dragging: the card, where the finger is, and where things sit on screen
	const board = useRef<ComponentRef<typeof View>>(null);
	const row = useRef<ComponentRef<typeof ScrollView>>(null);
	const origin = useRef({ x: 0, y: 0 });
	const scrollX = useRef(0);
	const layouts = useRef<Layouts>({ bodyY: {}, scrollY: {}, cards: {} });
	const [dragging, setDragging] = useState<TaskItem | null>(null);
	const fingerX = useSharedValue(0);
	const fingerY = useSharedValue(0);
	const originX = useSharedValue(0);
	const originY = useSharedValue(0);
	const ghost = useAnimatedStyle(() => ({
		transform: [
			{ translateX: fingerX.value - originX.value - colW / 2 },
			{ translateY: fingerY.value - originY.value - 28 },
		],
	}));

	// the row's left edge for each column, collapsed ones narrower
	const lefts: number[] = [];
	let x = PAD;
	for (const c of columns) {
		lefts.push(x);
		x += (collapsed.has(c.key) ? 44 : colW) + GAP;
	}

	// near an edge while dragging, the row scrolls that way
	useEffect(() => {
		if (!dragging) return;
		const timer = setInterval(() => {
			const fx = fingerX.value - origin.current.x;
			const step = fx < 40 ? -14 : fx > width - 40 ? 14 : 0;
			if (!step) return;
			scrollX.current = Math.max(0, scrollX.current + step);
			row.current?.scrollTo({ x: scrollX.current, animated: false });
		}, 16);
		return () => clearInterval(timer);
	}, [dragging, fingerX, width]);

	const start = (t: TaskItem) => {
		board.current?.measureInWindow((wx, wy) => {
			origin.current = { x: wx, y: wy };
			originX.value = wx;
			originY.value = wy;
		});
		setDragging(t);
	};

	/** Where the card was let go: which column, and before which card. */
	const drop = (t: TaskItem, absX: number, absY: number) => {
		setDragging(null);
		const bx = absX - origin.current.x + scrollX.current;
		let i = 0;
		lefts.forEach((l, k) => {
			if (bx >= l - GAP / 2) i = k;
		});
		const col = columns[i];
		if (!col) return;
		const L = layouts.current;
		const y =
			absY -
			origin.current.y -
			(L.bodyY[col.key] ?? 0) +
			(L.scrollY[col.key] ?? 0);
		const spots = L.cards[col.key] ?? {};
		const over =
			col.tasks.find((c) => {
				const s = spots[c.id];
				return s && y < s.y + s.h / 2;
			})?.id ??
			// past the last card: in its own column that means "after the last one"
			(col.key === t.status ? col.tasks.at(-1)?.id : undefined) ??
			`col:${col.key}`;
		const plan = planDrop(columns, t.id, t.status, col.key, over, sort);
		if (plan)
			void update(t, {
				...plan.set,
				...(plan.sortOrder !== undefined && { sortOrder: plan.sortOrder }),
			});
	};

	return (
		<View ref={board} className="flex-1">
			<ScrollView
				ref={row}
				horizontal
				style={{ flex: 1 }}
				scrollEnabled={!dragging}
				showsHorizontalScrollIndicator={false}
				snapToOffsets={lefts.map((l) => l - PAD)}
				decelerationRate="fast"
				onScroll={(e) => {
					scrollX.current = e.nativeEvent.contentOffset.x;
				}}
				scrollEventThrottle={16}
				contentContainerStyle={{
					paddingHorizontal: PAD,
					gap: GAP,
					paddingTop: 10,
					paddingBottom: 10,
				}}
			>
				{columns.map((col) =>
					collapsed.has(col.key) ? (
						<CollapsedColumn
							key={col.key}
							col={col}
							onExpand={() => setCollapsed(col.key, false)}
						/>
					) : (
						<Column
							key={col.key}
							col={col}
							width={colW}
							projectId={projectId}
							showProject={showProject}
							dragging={!!dragging}
							layouts={layouts.current}
							onCollapse={() => setCollapsed(col.key, true)}
							drag={{ start, drop, fingerX, fingerY }}
						/>
					),
				)}
			</ScrollView>
			{dragging && (
				<Animated.View
					pointerEvents="none"
					className="absolute top-0 left-0"
					style={[{ width: colW, opacity: 0.95 }, ghost]}
				>
					<Card t={dragging} showProject={showProject} lifted />
				</Animated.View>
			)}
		</View>
	);
}

type Drag = {
	start: (t: TaskItem) => void;
	drop: (t: TaskItem, x: number, y: number) => void;
	fingerX: SharedValue<number>;
	fingerY: SharedValue<number>;
};

/** Collapsed columns, remembered per board on this phone. */
function useCollapsed(key: string) {
	const storage = `zadaci.board.${key.replace(/[^\w.-]/g, "_")}`;
	const [set, setSet] = useState<Set<string>>(new Set());
	useEffect(() => {
		SecureStore.getItemAsync(storage)
			.then((v) => setSet(new Set(JSON.parse(v ?? "[]") as string[])))
			.catch(() => {});
	}, [storage]);
	const change = (col: string, on: boolean) =>
		setSet((prev) => {
			const next = new Set(prev);
			if (on) next.add(col);
			else next.delete(col);
			void SecureStore.setItemAsync(storage, JSON.stringify([...next])).catch(
				() => {},
			);
			return next;
		});
	return [set, change] as const;
}

function CollapsedColumn({
	col,
	onExpand,
}: {
	col: Group<TaskItem>;
	onExpand: () => void;
}) {
	const q = useQ();
	return (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={`Expand ${col.name}`}
			onPress={onExpand}
			className="w-[44px] items-center gap-3 rounded-xl py-3"
			style={{ backgroundColor: q.surface2 }}
		>
			<StatusIcon status={col.key} />
			<Text className="font-medium text-xs" style={{ color: q.text3 }}>
				{col.tasks.length}
			</Text>
			<View
				style={{ width: 20, height: 140 }}
				className="items-center justify-center"
			>
				<Text
					numberOfLines={1}
					className="font-semibold text-sm text-foreground"
					style={{
						width: 140,
						textAlign: "center",
						transform: [{ rotate: "90deg" }],
					}}
				>
					{col.name}
				</Text>
			</View>
		</Pressable>
	);
}

const FIRST_CARDS = 12;
const MORE_CARDS = 24;

function Column({
	col,
	width,
	projectId,
	showProject,
	dragging,
	layouts,
	onCollapse,
	drag,
}: {
	col: Group<TaskItem>;
	width: number;
	projectId?: string;
	showProject?: boolean;
	dragging: boolean;
	layouts: Layouts;
	onCollapse: () => void;
	drag: Drag;
}) {
	const { update, canEdit, projects, refreshing, refresh } = useTaskView();
	const q = useQ();
	const accent = useThemeColor("accent");
	const [composing, setComposing] = useState(false);
	// a long column draws its first cards, then more as it's scrolled near the end: drawing every
	// card at once (each one draggable) held the phone up for a moment after the board loaded
	const [limit, setLimit] = useState(FIRST_CARDS);
	// across projects new cards go to the first project you can edit, as on the website
	const target = projectId ?? projects.find((p) => canEdit(p.id))?.id;
	const editable = !!target && canEdit(target);
	const done = col.key === "completed";
	const some = col.tasks.some((t) => canEdit(t.projectId));
	layouts.cards[col.key] ??= {};

	return (
		<View
			accessibilityLabel={col.name}
			className="rounded-xl pb-1"
			style={{ width, backgroundColor: q.surface2 }}
		>
			<View className="flex-row items-center gap-2 py-2 pr-1.5 pl-3">
				<StatusIcon status={col.key} />
				<Text className="font-semibold text-sm text-foreground">
					{col.name}
				</Text>
				<Text className="font-medium text-xs" style={{ color: q.text3 }}>
					{col.tasks.length}
				</Text>
				<View className="flex-1" />
				{editable && (
					<Pressable
						accessibilityRole="button"
						accessibilityLabel={`Add task to ${col.name}`}
						onPress={() => setComposing(true)}
						className="size-7 items-center justify-center rounded-md"
					>
						<Icon name="hugeicons:plus-sign" size={14} color={q.text2} />
					</Pressable>
				)}
				<PickPill
					label="Column options"
					heading={col.name}
					width={220}
					className="size-7 items-center justify-center rounded-md"
					pill={<Icon name="solar:menu-dots-bold" size={14} color={q.text2} />}
					items={[
						...(editable ? [{ id: "add", name: "Add task" }] : []),
						{ id: "collapse", name: "Collapse column" },
						...(!done && some
							? [{ id: "done", name: "Mark all as done" }]
							: []),
						...(some ? [{ id: "prio", name: "Sort by priority" }] : []),
					]}
					onPick={(id) => {
						if (id === "add") setComposing(true);
						if (id === "collapse") onCollapse();
						if (id === "done")
							for (const t of col.tasks)
								if (canEdit(t.projectId))
									void update(t, { status: "completed" });
						if (id === "prio")
							[...col.tasks]
								.sort((a, b) => priority(b.priority).w - priority(a.priority).w)
								.forEach((t, i) => {
									if (canEdit(t.projectId) && t.sortOrder !== i + 1)
										void update(t, { sortOrder: i + 1 });
								});
					}}
				/>
			</View>
			<ScrollView
				className="flex-1"
				scrollEnabled={!dragging}
				onLayout={(e) => {
					layouts.bodyY[col.key] = 10 + e.nativeEvent.layout.y;
				}}
				onScroll={(e) => {
					const { contentOffset, layoutMeasurement, contentSize } =
						e.nativeEvent;
					layouts.scrollY[col.key] = contentOffset.y;
					if (
						limit < col.tasks.length &&
						contentOffset.y + layoutMeasurement.height >
							contentSize.height - 400
					)
						setLimit((n) => n + MORE_CARDS);
				}}
				scrollEventThrottle={32}
				keyboardShouldPersistTaps="handled"
				contentContainerClassName="gap-2 px-2 pb-3"
				refreshControl={
					<Refresh
						refreshing={refreshing}
						onRefresh={refresh}
						tintColor={accent}
						colors={[accent]}
					/>
				}
			>
				{col.tasks.slice(0, limit).map((t) => (
					<View
						key={t.id}
						onLayout={(e) => {
							const { y, height } = e.nativeEvent.layout;
							(layouts.cards[col.key] as Layouts["cards"][string])[t.id] = {
								y,
								h: height,
							};
						}}
					>
						<DraggableCard t={t} showProject={showProject} drag={drag} />
					</View>
				))}
				{composing && target ? (
					<Composer
						status={col.key}
						projectId={target}
						onClose={() => setComposing(false)}
					/>
				) : (
					editable && (
						<Pressable
							accessibilityRole="button"
							onPress={() => setComposing(true)}
							className="flex-row items-center gap-1.5 rounded-lg px-2 py-2"
						>
							<Icon name="hugeicons:plus-sign" size={14} color={q.text3} />
							<Text className="font-normal text-sm" style={{ color: q.text3 }}>
								Add task
							</Text>
						</Pressable>
					)
				)}
			</ScrollView>
		</View>
	);
}

/** A card you can hold to drag; a plain card where you can't edit. */
function DraggableCard({
	t,
	showProject,
	drag,
}: {
	t: TaskItem;
	showProject?: boolean;
	drag: Drag;
}) {
	const { canEdit } = useTaskView();
	// a hold that turned into a drag isn't also a tap that opens the task
	const moved = useRef(false);
	const card = <Card t={t} showProject={showProject} moved={moved} />;
	if (!canEdit(t.projectId)) return card;
	const { fingerX, fingerY, start, drop } = drag;
	const begin = () => {
		moved.current = true;
		start(t);
	};
	const end = (x: number, y: number) => drop(t, x, y);
	// cleared a moment later, after the press that ends the drag has been ignored
	const settle = () => setTimeout(() => (moved.current = false), 50);
	const pan = Gesture.Pan()
		.activateAfterLongPress(350)
		.onStart((e) => {
			fingerX.value = e.absoluteX;
			fingerY.value = e.absoluteY;
			runOnJS(begin)();
		})
		.onUpdate((e) => {
			fingerX.value = e.absoluteX;
			fingerY.value = e.absoluteY;
		})
		.onEnd((e) => {
			runOnJS(end)(e.absoluteX, e.absoluteY);
		})
		.onFinalize(() => {
			runOnJS(settle)();
		});
	return <GestureDetector gesture={pan}>{card}</GestureDetector>;
}

/** One card (the website's kcard). */
function Card({
	t,
	showProject,
	lifted,
	moved,
}: {
	t: TaskItem;
	showProject?: boolean;
	/** the copy that follows the finger */
	lifted?: boolean;
	moved?: { current: boolean };
}) {
	const { update, openTask, canEdit, project, member, members } = useTaskView();
	const q = useQ();
	const labels = useLabels();
	const accent = useThemeColor("accent");
	const editable = canEdit(t.projectId) && !lifted;
	const done = t.status === "completed";
	const p = project(t.projectId);
	const people = t.assigneeIds.flatMap((id) => member(id) ?? []);
	const pct = t.subtaskCount ? t.subtaskDone / t.subtaskCount : 0;
	const n = t.dueDate ? daysUntil(t.dueDate) : 0;
	const dueTone = isClosed(t.status)
		? q.text2
		: n < 0
			? q.red
			: n <= 1
				? q.amber
				: q.text2;
	const meta = "flex-row items-center gap-1";

	return (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={t.name}
			onPress={() => {
				if (!moved?.current) openTask(t.id);
			}}
			className="gap-2 rounded-[10px] border border-border bg-surface px-3 py-2.5"
			style={lifted ? { elevation: 8, borderColor: accent } : undefined}
		>
			{!!t.labels.length && (
				<View className="flex-row flex-wrap gap-1">
					{t.labels.map((id) => {
						const l = labels.find((x) => x.id === id);
						if (!l) return null;
						return (
							<View
								key={id}
								className="h-5 flex-row items-center gap-1 rounded-[5px] border border-border px-1.5"
							>
								<View
									className="size-1.5 rounded-full"
									style={{ backgroundColor: labelColor(q, l.c) }}
								/>
								<Text
									className="font-normal text-[11px]"
									style={{ color: q.text2 }}
								>
									{l.name}
								</Text>
							</View>
						);
					})}
				</View>
			)}
			<View className="flex-row items-start gap-1.5">
				{done && (
					<View className="mt-0.5" accessibilityLabel="Done">
						<StatusIcon status="completed" />
					</View>
				)}
				<Text
					className={`min-w-0 flex-1 font-medium text-sm leading-5 ${done ? "text-muted" : "text-foreground"}`}
				>
					{t.name}
				</Text>
				{editable && <CardMenu t={t} />}
			</View>
			{!!t.subtaskCount && (
				<View className={meta}>
					<Icon
						name="solar:checklist-minimalistic-linear"
						size={12}
						color={q.text3}
					/>
					<Text className="font-normal text-xs" style={{ color: q.text3 }}>
						{t.subtaskDone}/{t.subtaskCount}
					</Text>
					<View
						className="ml-1 h-1 flex-1 overflow-hidden rounded-full"
						style={{ backgroundColor: q.surface2 }}
					>
						<View
							className="h-full rounded-full"
							style={{
								width: `${Math.round(pct * 100)}%`,
								backgroundColor: pct === 1 ? q.green : accent,
							}}
						/>
					</View>
				</View>
			)}
			<View className="flex-row flex-wrap items-center gap-x-2.5 gap-y-1">
				{showProject && p && (
					<View
						accessibilityLabel={p.title}
						className="size-2 rounded-sm"
						style={{ backgroundColor: projectColor(p.color) }}
					/>
				)}
				<Text
					className="text-[11px]"
					style={{ fontFamily: "PlexMono-Medium", color: q.text3 }}
				>
					{t.key}
				</Text>
				{editable ? (
					<PickPill
						label={`Priority: ${priority(t.priority).name}`}
						className={meta}
						pill={<PrIcon p={t.priority} size={13} />}
						items={PRIORITIES.map((x) => ({
							id: x.id,
							name: x.name,
							icon: <PrIcon p={x.id} />,
							on: x.id === t.priority,
						}))}
						onPick={(v) => void update(t, { priority: v })}
					/>
				) : (
					<PrIcon p={t.priority} size={13} />
				)}
				{t.dueDate &&
					(editable ? (
						<PickPill
							label="Due date"
							width={276}
							className={meta}
							pill={<DueText day={t.dueDate} tone={dueTone} />}
							content={(close) => (
								<DateContent
									value={t.dueDate}
									onPick={(d) => void update(t, { dueDate: d })}
									close={close}
								/>
							)}
						/>
					) : (
						<DueText day={t.dueDate} tone={dueTone} />
					))}
				{t.recur && (
					<View accessibilityLabel={`Repeats ${t.recur.toLowerCase()}`}>
						<Icon name="solar:repeat-linear" size={12} color={q.text3} />
					</View>
				)}
				{!!t.commentCount && (
					<View
						className={meta}
						accessibilityLabel={`${t.commentCount} comments`}
					>
						<Icon
							name="solar:chat-round-line-linear"
							size={12}
							color={q.text3}
						/>
						<Text className="font-normal text-xs" style={{ color: q.text3 }}>
							{t.commentCount}
						</Text>
					</View>
				)}
				{!!t.attachmentCount && (
					<View
						className={meta}
						accessibilityLabel={`${t.attachmentCount} attachments`}
					>
						<Icon name="solar:paperclip-linear" size={12} color={q.text3} />
						<Text className="font-normal text-xs" style={{ color: q.text3 }}>
							{t.attachmentCount}
						</Text>
					</View>
				)}
				<View className="flex-1" />
				{editable ? (
					<PickPill
						label={`Assignees: ${people.map((m) => m.name).join(", ") || "none"}`}
						multi
						search="Assign to…"
						className={meta}
						pill={<Faces people={people} />}
						items={members.map((m) => ({
							id: m.id,
							name: m.name,
							icon: <Av name={m.name} image={m.image} size={18} />,
							on: t.assigneeIds.includes(m.id),
						}))}
						onPick={(id) =>
							void update(t, {
								assigneeIds: t.assigneeIds.includes(id)
									? t.assigneeIds.filter((x) => x !== id)
									: [...t.assigneeIds, id],
							})
						}
					/>
				) : (
					people.length > 0 && <Faces people={people} />
				)}
			</View>
		</Pressable>
	);
}

function DueText({ day, tone }: { day: string; tone: string }) {
	return (
		<View className="flex-row items-center gap-1">
			<Icon name="solar:calendar-linear" size={12} color={tone} />
			<Text className="font-normal text-xs" style={{ color: tone }}>
				{relDay(day)}
			</Text>
		</View>
	);
}

/** Up to three faces, overlapping, or the empty circle (the website's Faces). */
function Faces({
	people,
}: {
	people: { id: string; name: string; image: string | null }[];
}) {
	if (!people.length) return <Av name="" empty size={18} />;
	return (
		<View className="flex-row">
			{people.slice(0, 3).map((m, i) => (
				<View key={m.id} style={i ? { marginLeft: -5 } : undefined}>
					<Av name={m.name} image={m.image} size={18} />
				</View>
			))}
		</View>
	);
}

/** A card's …: complete or reopen, move to another column, or open it (the hover actions). */
function CardMenu({ t }: { t: TaskItem }) {
	const { update, openTask } = useTaskView();
	const q = useQ();
	const done = t.status === "completed";
	return (
		<PickPill
			label="Task options"
			width={230}
			className="-mt-0.5 -mr-1 size-6 items-center justify-center rounded-md"
			pill={<Icon name="solar:menu-dots-bold" size={13} color={q.text3} />}
			items={[
				{ id: "open", name: "Open" },
				{ id: "done", name: done ? "Reopen" : "Mark complete" },
				...TASK_STATUSES.filter((s) => s.id !== t.status).map((s, i) => ({
					id: `to:${s.id}`,
					name: `Move to ${s.name}`,
					icon: <StatusIcon status={s.id} />,
					separator: i === 0,
				})),
			]}
			onPick={(id) => {
				if (id === "open") openTask(t.id);
				else if (id === "done")
					void update(t, { status: done ? "todo" : "completed" });
				else void update(t, { status: id.slice(3) });
			}}
		/>
	);
}

/** A new card at the bottom of a column (the website's composer): Add keeps it open for the next. */
function Composer({
	status,
	projectId,
	onClose,
}: {
	status: string;
	projectId: string;
	onClose: () => void;
}) {
	const { create } = useTaskView();
	const q = useQ();
	const [title, setTitle] = useState("");
	const add = () => {
		const name = title.trim();
		if (!name) return;
		setTitle("");
		void create({ projectId, title: name, status });
	};
	return (
		<View className="gap-2 rounded-[10px] border border-border bg-surface p-2.5">
			<TextInput
				accessibilityLabel="New task name"
				placeholder="Task name"
				placeholderTextColor={q.text3}
				value={title}
				onChangeText={setTitle}
				onSubmitEditing={add}
				submitBehavior="submit"
				returnKeyType="done"
				autoFocus
				multiline
				style={noOutline}
				className="min-h-[40px] font-normal text-sm text-foreground"
			/>
			<View className="flex-row justify-end gap-2">
				<Button size="sm" variant="ghost" onPress={onClose}>
					<Button.Label>Done</Button.Label>
				</Button>
				<Button size="sm" onPress={add}>
					<Button.Label>Add</Button.Label>
				</Button>
			</View>
		</View>
	);
}
