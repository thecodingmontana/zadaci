import { useThemeColor } from "heroui-native";
import { type ReactNode, useState } from "react";
import {
	Alert,
	Pressable,
	ScrollView,
	Text,
	TextInput,
	View,
} from "react-native";
import {
	BULK_UPDATE_TASKS,
	DELETE_TASKS,
	RESTORE_TASKS,
	TASK_DETAIL,
	type TaskItem,
	type TaskPatch,
} from "@zadaci/shared/graphql/operations";
import { toast } from "@zadaci/shared/lib/toast";
import { count } from "@zadaci/shared/lib/utils";
import type { Group, ViewState } from "@zadaci/shared/lib/view-engine";
import { Icon } from "@/icons";
import { graphql } from "@/lib/api";
import { useQuery } from "@/lib/query";
import { projectColor } from "@/workspace/parts";
import {
	Av,
	noOutline,
	PickPill,
	PrIcon,
	StatusIcon,
	useQ,
} from "@/workspace/task-bits";
import {
	CellAssignee,
	CellDue,
	CellLabels,
	CellPrio,
	CellProject,
	CellStatus,
	priorityItems,
	statusItems,
	useAssigneeItems,
} from "./cells";
import { useTaskView } from "./context";
import { Refresh } from "@/workspace/refresh";

// The List view (the website's tasks/list-view.tsx) as it shows on a phone: groups that fold, and
// each task a card (its check, key and title, then its fields as pills to change). Ticking the
// boxes brings up the bulk bar.

export type Col =
	| "status"
	| "assignee"
	| "priority"
	| "due"
	| "labels"
	| "project";
const CELL: Record<Col, (p: { t: TaskItem }) => ReactNode> = {
	status: CellStatus,
	assignee: CellAssignee,
	priority: CellPrio,
	due: CellDue,
	labels: CellLabels,
	project: CellProject,
};

export function ListView({
	groups,
	cols = ["status", "assignee", "priority", "due", "labels"],
	projectId,
	complete,
	empty,
	groupIcon,
}: {
	groups: Group<TaskItem>[];
	view: ViewState;
	setView: (patch: Partial<ViewState>) => void;
	cols?: string[];
	/** where new tasks go when the group doesn't say */
	projectId?: string;
	/** round "complete" checkboxes instead of selection (My Tasks) */
	complete?: boolean;
	empty?: ReactNode;
	/** custom group icons (My Tasks); default comes from what the group sets */
	groupIcon?: (key: string) => ReactNode;
	/** shortcut: drag to reorder isn't on the phone yet; change status or group fields with the pills */
	drag?: boolean;
}) {
	const { canEdit, projects, refreshing, refresh, slug } = useTaskView();
	const accent = useThemeColor("accent");
	const [selected, setSelected] = useState<Set<string>>(new Set());
	const [collapsed, setCollapsed] = useState<Set<string>>(
		() => new Set(groups.filter((g) => g.collapsed).map((g) => g.key)),
	);
	const listed = groups.flatMap((g) => g.tasks);
	// only tasks the viewer can edit can be picked for bulk changes
	const all = listed.filter((t) => canEdit(t.projectId));
	const showHeaders = groups.length > 1 || groups[0]?.key !== "all";
	const fallbackProject =
		projectId ??
		projects.find((p) => p.status !== "complete" && canEdit(p.id))?.id;
	const ids = all.filter((t) => selected.has(t.id)).map((t) => t.id);

	return (
		<View className="flex-1">
			<ScrollView
				contentContainerClassName="px-4 pb-28"
				keyboardShouldPersistTaps="handled"
				refreshControl={
					<Refresh
						refreshing={refreshing}
						onRefresh={refresh}
						tintColor={accent}
						colors={[accent]}
					/>
				}
			>
				{!listed.length && empty
					? empty
					: groups.map((g) => {
							const open = !collapsed.has(g.key);
							const target = g.set.projectId ?? fallbackProject;
							return (
								<View key={g.key}>
									{showHeaders && (
										<GroupHead
											g={g}
											icon={groupIcon?.(g.key)}
											open={open}
											onToggle={() => {
												const next = new Set(collapsed);
												next.has(g.key) ? next.delete(g.key) : next.add(g.key);
												setCollapsed(next);
											}}
										/>
									)}
									{open &&
										g.tasks.map((t) => (
											<Row
												key={t.id}
												t={t}
												cols={cols as Col[]}
												complete={complete}
												selected={selected.has(t.id)}
												onSelect={() => {
													const next = new Set(selected);
													next.has(t.id) ? next.delete(t.id) : next.add(t.id);
													setSelected(next);
												}}
											/>
										))}
									{open && target && <Composer group={g} projectId={target} />}
								</View>
							);
						})}
			</ScrollView>
			{!complete && (
				<BulkBar ids={ids} slug={slug} onClear={() => setSelected(new Set())} />
			)}
		</View>
	);
}

function GroupHead({
	g,
	open,
	onToggle,
	icon: custom,
}: {
	g: Group<TaskItem>;
	open: boolean;
	onToggle: () => void;
	icon?: ReactNode;
}) {
	const { member, project } = useTaskView();
	const q = useQ();
	let icon: ReactNode;
	if (custom) icon = custom;
	else if (g.set.status) icon = <StatusIcon status={g.set.status} />;
	else if (g.set.priority) icon = <PrIcon p={g.set.priority} />;
	else if ("assigneeId" in g.set) {
		const m = member(g.set.assigneeId ?? null);
		icon = m ? <Av name={m.name} image={m.image} /> : <Av name="" empty />;
	} else if (g.set.projectId)
		icon = (
			<View
				className="size-2 rounded-sm"
				style={{
					backgroundColor: projectColor(project(g.set.projectId)?.color),
				}}
			/>
		);
	else icon = <Icon name="solar:calendar-linear" size={14} color={q.text2} />;
	return (
		<Pressable
			accessibilityRole="button"
			accessibilityState={{ expanded: open }}
			accessibilityLabel={`${g.name}, ${g.tasks.length}`}
			onPress={onToggle}
			className="mt-2.5 h-9 flex-row items-center gap-2 border-b border-border"
		>
			<Icon
				name={
					open ? "solar:alt-arrow-down-linear" : "solar:alt-arrow-right-linear"
				}
				size={13}
				color={q.text3}
			/>
			{icon}
			<Text className="font-semibold text-sm text-foreground">{g.name}</Text>
			<Text className="font-medium text-sm" style={{ color: q.text3 }}>
				{g.tasks.length}
			</Text>
		</Pressable>
	);
}

function Row({
	t,
	cols,
	complete,
	selected,
	onSelect,
}: {
	t: TaskItem;
	cols: Col[];
	complete?: boolean;
	selected: boolean;
	onSelect: () => void;
}) {
	const { update, openTask, canEdit } = useTaskView();
	const q = useQ();
	const accent = useThemeColor("accent");
	const editable = canEdit(t.projectId);
	const [editing, setEditing] = useState(false);
	const [title, setTitle] = useState(t.name);
	const [expanded, setExpanded] = useState(false);
	const done = t.status === "completed";
	const commit = () => {
		setEditing(false);
		const next = title.trim();
		if (next && next !== t.name) update(t, { title: next });
		else setTitle(t.name);
	};
	const mini = (icon: Parameters<typeof Icon>[0]["name"], text: string) => (
		<View className="flex-row items-center gap-0.5">
			<Icon name={icon} size={11} color={q.text3} />
			<Text className="font-normal text-[11px]" style={{ color: q.text3 }}>
				{text}
			</Text>
		</View>
	);

	return (
		<View
			className="my-1.5 gap-1 rounded-xl border border-border px-1.5 py-2.5"
			style={selected ? { backgroundColor: `${accent}14` } : undefined}
		>
			<View className="flex-row items-start gap-1.5">
				{/* complete (My Tasks) or select for the bulk bar */}
				<Pressable
					accessibilityRole="checkbox"
					accessibilityState={{
						checked: complete ? done : selected,
						disabled: !editable,
					}}
					accessibilityLabel={
						complete ? `Mark ${t.name} complete` : `Select ${t.name}`
					}
					disabled={!editable}
					onPress={() =>
						complete
							? update(t, { status: done ? "todo" : "completed" })
							: onSelect()
					}
					hitSlop={8}
					className="mt-0.5 size-6 items-center justify-center"
				>
					<View
						className={`size-4 items-center justify-center border ${complete ? "rounded-full" : "rounded"}`}
						style={{
							borderColor: (complete ? done : selected)
								? complete
									? q.done
									: accent
								: q.borderStrong,
							backgroundColor: (complete ? done : selected)
								? complete
									? q.done
									: accent
								: undefined,
							opacity: editable ? 1 : 0.5,
						}}
					>
						{(complete ? done : selected) && (
							<Icon name="tick" size={10} color="#fff" />
						)}
					</View>
				</Pressable>
				<View className="min-w-0 flex-1 flex-row flex-wrap items-center gap-x-2 gap-y-1 pt-0.5">
					{!!t.subtaskCount && (
						<Pressable
							accessibilityRole="button"
							accessibilityState={{ expanded }}
							accessibilityLabel={expanded ? "Hide subtasks" : "Show subtasks"}
							onPress={() => setExpanded(!expanded)}
							hitSlop={6}
						>
							<Icon
								name={
									expanded
										? "solar:alt-arrow-down-linear"
										: "solar:alt-arrow-right-linear"
								}
								size={13}
								color={q.text2}
							/>
						</Pressable>
					)}
					<Text
						className="text-[11px]"
						style={{ fontFamily: "PlexMono-Medium", color: q.text3 }}
					>
						{t.key}
					</Text>
					{editing ? (
						<TextInput
							accessibilityLabel="Task title"
							value={title}
							onChangeText={setTitle}
							onBlur={commit}
							onSubmitEditing={commit}
							autoFocus
							style={noOutline}
							className="min-w-0 flex-1 py-0 font-normal text-sm text-foreground"
						/>
					) : (
						<Pressable
							accessibilityRole="link"
							accessibilityHint={editable ? "Hold to rename" : undefined}
							onPress={() => openTask(t.id)}
							onLongPress={() => editable && setEditing(true)}
							className="min-w-0 shrink"
						>
							<Text
								className={`font-normal text-sm ${done ? "text-muted line-through" : "text-foreground"}`}
							>
								{t.name}
							</Text>
						</Pressable>
					)}
					{t.recur && mini("solar:repeat-linear", "")}
					{!!t.subtaskCount &&
						mini(
							"solar:checklist-minimalistic-linear",
							`${t.subtaskDone}/${t.subtaskCount}`,
						)}
					{!!t.commentCount &&
						mini("solar:chat-round-line-linear", String(t.commentCount))}
				</View>
			</View>
			<View className="flex-row flex-wrap items-center pl-6">
				{cols.map((c) => {
					const Cell = CELL[c];
					// an empty labels cell takes no room on a phone, as on the website
					if (c === "labels" && !t.labels.length && !editable) return null;
					return <Cell key={c} t={t} />;
				})}
			</View>
			{expanded && <SubRows parent={t} />}
		</View>
	);
}

function SubRows({ parent }: { parent: TaskItem }) {
	const { slug, update, canEdit } = useTaskView();
	const q = useQ();
	const detail = useQuery(TASK_DETAIL, { slug, id: parent.id });
	const subs = detail.data?.workspace?.task?.subtasks ?? [];
	return (
		<View
			className="mt-1 ml-6 rounded-lg"
			style={{ backgroundColor: q.surface2 }}
		>
			{subs.map((s) => {
				const done = s.status === "completed";
				return (
					<Pressable
						key={s.id}
						accessibilityRole="checkbox"
						accessibilityState={{
							checked: done,
							disabled: !canEdit(parent.projectId),
						}}
						accessibilityLabel={`${done ? "Reopen" : "Complete"} subtask ${s.name}`}
						disabled={!canEdit(parent.projectId)}
						onPress={async () => {
							await update(s, { status: done ? "todo" : "completed" });
							await detail.reload();
						}}
						className="h-8 flex-row items-center gap-2 px-3"
					>
						<View
							className="size-3.5 items-center justify-center rounded border"
							style={{
								borderColor: done ? q.done : q.borderStrong,
								backgroundColor: done ? q.done : undefined,
							}}
						>
							{done && <Icon name="tick" size={9} color="#fff" />}
						</View>
						<Text
							numberOfLines={1}
							className={`flex-1 font-normal text-sm ${done ? "text-muted line-through" : "text-foreground"}`}
						>
							{s.name}
						</Text>
					</Pressable>
				);
			})}
		</View>
	);
}

/** "Add task" at the end of a group; submitting adds and keeps it open (the website's composer). */
function Composer({
	group,
	projectId,
}: {
	group: Group<TaskItem>;
	projectId: string;
}) {
	const { create, canEdit } = useTaskView();
	const q = useQ();
	const [open, setOpen] = useState(false);
	const [title, setTitle] = useState("");
	if (!canEdit(projectId)) return null;
	if (!open)
		return (
			<Pressable
				accessibilityRole="button"
				onPress={() => setOpen(true)}
				className="h-10 flex-row items-center gap-2 pl-6"
			>
				<Icon name="hugeicons:plus-sign" size={14} color={q.text3} />
				<Text className="font-normal text-sm" style={{ color: q.text3 }}>
					Add task
				</Text>
			</Pressable>
		);
	return (
		<View
			className="h-10 flex-row items-center gap-2 rounded-lg pl-6"
			style={{ backgroundColor: q.surface2 }}
		>
			<Icon name="hugeicons:plus-sign" size={14} color={q.text3} />
			<TextInput
				accessibilityLabel="New task name"
				placeholder="Task name, then Enter to add"
				placeholderTextColor={q.text3}
				value={title}
				onChangeText={setTitle}
				autoFocus
				blurOnSubmit={false}
				returnKeyType="done"
				onSubmitEditing={async () => {
					const name = title.trim();
					if (!name) return setOpen(false);
					setTitle("");
					await create({
						projectId,
						title: name,
						...(group.set as TaskPatch),
					});
				}}
				onBlur={() => !title.trim() && setOpen(false)}
				style={noOutline}
				className="flex-1 py-0 font-normal text-sm text-foreground"
			/>
		</View>
	);
}

/** Actions for the ticked rows (the website's bulk bar); the board can use it too. */
export function BulkBar({
	ids,
	slug,
	onClear,
}: {
	ids: string[];
	slug: string;
	onClear: () => void;
}) {
	const { reload } = useTaskView();
	const q = useQ();
	const assignees = useAssigneeItems([]);
	if (!ids.length) return null;
	const label = count(ids.length, "task");
	const apply = (patch: TaskPatch) =>
		toast
			.promise(
				graphql(BULK_UPDATE_TASKS, { slug, ids, patch }).then(async (d) => {
					await reload();
					return d;
				}),
				{
					loading: `Updating ${label}…`,
					success: (d) => `Updated ${count(d.bulkUpdateTasks, "task")}`,
					error: "Couldn't update those tasks",
				},
			)
			.catch(() => {});
	const remove = async () => {
		const id = toast.pending(`Deleting ${label}…`);
		try {
			await graphql(DELETE_TASKS, { slug, ids });
			await reload();
			onClear();
			toast.update(id, {
				title: `Deleted ${label}`,
				type: "success",
				action: {
					label: "Undo",
					onClick: () =>
						void graphql(RESTORE_TASKS, { slug, ids })
							.then(reload)
							.then(() => toast.success(`Restored ${label}`))
							.catch((error: Error) =>
								toast.error("Couldn't restore them", { desc: error.message }),
							),
				},
			});
		} catch (error) {
			toast.update(id, {
				title: "Couldn't delete those tasks",
				desc: (error as Error).message,
				type: "error",
			});
		}
	};
	const btn = (icon: Parameters<typeof Icon>[0]["name"], text: string) => (
		<>
			<Icon name={icon} size={14} color={q.text2} />
			<Text className="font-medium text-sm text-foreground">{text}</Text>
		</>
	);
	const cls =
		"h-8 flex-row items-center gap-1.5 rounded-lg border border-border px-2";
	return (
		<View
			accessibilityRole="toolbar"
			accessibilityLabel="Bulk actions"
			className="absolute inset-x-3 bottom-3 rounded-2xl border border-border bg-surface p-2.5"
			style={{ elevation: 6 }}
		>
			<View className="mb-2 flex-row items-center justify-between px-1">
				<Text className="font-semibold text-sm text-foreground">
					{ids.length} selected
				</Text>
				<Pressable
					accessibilityRole="button"
					accessibilityLabel="Clear selection"
					onPress={onClear}
					hitSlop={8}
				>
					<Icon name="solar:close-circle-linear" size={16} color={q.text2} />
				</Pressable>
			</View>
			<ScrollView horizontal showsHorizontalScrollIndicator={false}>
				<View className="flex-row gap-1.5">
					<PickPill
						label="Status"
						className={cls}
						pill={btn("solar:record-circle-linear", "Status")}
						items={statusItems("")}
						onPick={(status) => apply({ status })}
					/>
					<PickPill
						label="Assignee"
						className={cls}
						search="Assign to…"
						pill={btn("solar:user-linear", "Assignee")}
						items={assignees.map((a) => ({ ...a, on: false }))}
						onPick={(id) => apply({ assigneeId: id || null })}
					/>
					<PickPill
						label="Priority"
						className={cls}
						pill={btn("solar:chart-2-linear", "Priority")}
						items={priorityItems("")}
						onPick={(priority) => apply({ priority })}
					/>
					<Pressable
						accessibilityRole="button"
						className={cls}
						onPress={() =>
							Alert.alert(
								`Delete ${label}?`,
								"Their subtasks are deleted too. You can undo this right after.",
								[
									{ text: "Cancel", style: "cancel" },
									{ text: "Delete", style: "destructive", onPress: remove },
								],
							)
						}
					>
						{btn("solar:trash-bin-minimalistic-linear", "Delete")}
					</Pressable>
				</View>
			</ScrollView>
		</View>
	);
}
