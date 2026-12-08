import { format, parseISO } from "date-fns";
import { useThemeColor } from "heroui-native";
import { type ReactNode, useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import type { TaskItem } from "@zadaci/shared/graphql/operations";
import { ESTIMATES, LABELS } from "@zadaci/shared/lib/tasks";
import { fmtDay } from "@zadaci/shared/lib/time";
import {
	type Group,
	isOverdue,
	type SortField,
	type ViewState,
} from "@zadaci/shared/lib/view-engine";
import { Icon } from "@/icons";
import { projectColor } from "@/workspace/parts";
import {
	DateContent,
	labelColor,
	noOutline,
	PickPill,
	StatusIcon,
	useQ,
} from "@/workspace/task-bits";
import {
	assigneeLabel,
	Faces,
	Lbl,
	PrPill,
	priorityItems,
	statusItems,
	StPill,
	toggleAssignee,
	useAssigneeItems,
} from "./cells";
import { useTaskView } from "./context";
import { Refresh } from "@/workspace/refresh";

// The Table view (the website's tasks/table-view.tsx): a spreadsheet of tasks, scrolled sideways,
// with hideable columns and cells you tap to change.

type ColKey =
	| "title"
	| "status"
	| "priority"
	| "assignee"
	| "due"
	| "start"
	| "labels"
	| "deps"
	| "estimate"
	| "created"
	| "project";
export const TABLE_COLS: [ColKey, string, number][] = [
	["title", "Task", 314],
	["status", "Status", 132],
	["priority", "Priority", 112],
	["assignee", "Assignee", 156],
	["due", "Due date", 112],
	["start", "Start date", 112],
	["labels", "Labels", 180],
	["deps", "Dependencies", 150],
	["estimate", "Estimate", 92],
	["created", "Created", 112],
	["project", "Project", 156],
];
const SORTABLE: Partial<Record<ColKey, SortField>> = {
	title: "title",
	status: "status",
	priority: "priority",
	assignee: "assignee",
	due: "due",
	start: "start",
	estimate: "estimate",
	created: "created",
	project: "project",
};
const RESET = "__reset";

/** The "Columns" toolbar menu: show or hide columns, reset widths. */
export function ColumnsMenu({
	view,
	setView,
	hideProject,
}: {
	view: ViewState;
	setView: (patch: Partial<ViewState>) => void;
	hideProject?: boolean;
}) {
	const q = useQ();
	return (
		<PickPill
			label="Columns"
			heading="Visible columns"
			multi
			pill={
				<>
					<Icon name="solar:widget-linear" size={14} color={q.text2} />
					<Text className="font-medium text-sm text-foreground">Columns</Text>
				</>
			}
			className="h-8 flex-row items-center gap-1.5 rounded-lg px-2"
			items={[
				...TABLE_COLS.filter(
					([k]) => k !== "title" && !(hideProject && k === "project"),
				).map(([k, name]) => ({
					id: k,
					name,
					on: !view.hidden.includes(k),
				})),
				{
					id: RESET,
					name: "Reset widths",
					icon: <Icon name="solar:restart-linear" size={14} color={q.text2} />,
					separator: true,
				},
			]}
			onPick={(k) =>
				k === RESET
					? setView({ colW: {} })
					: setView({
							hidden: view.hidden.includes(k)
								? view.hidden.filter((h) => h !== k)
								: [...view.hidden, k],
						})
			}
		/>
	);
}

export function TableView({
	groups,
	view,
	setView,
	projectId,
	onNew,
}: {
	groups: Group<TaskItem>[];
	view: ViewState;
	setView: (patch: Partial<ViewState>) => void;
	/** a project's table hides the Project column */
	projectId?: string;
	onNew?: () => void;
}) {
	const { refreshing, refresh } = useTaskView();
	const q = useQ();
	const accent = useThemeColor("accent");
	const cols = TABLE_COLS.filter(
		([k]) =>
			k === "title" ||
			(!view.hidden.includes(k) && !(projectId && k === "project")),
	);
	// shortcut: widths dragged on the website are kept; the phone can't drag them yet
	const width = (c: (typeof TABLE_COLS)[number]) => view.colW[c[0]] ?? c[2];
	const total = cols.reduce((sum, c) => sum + width(c), 0);
	const byId = new Map(groups.flatMap((g) => g.tasks).map((t) => [t.id, t]));

	return (
		<ScrollView
			contentContainerClassName="pb-24"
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
			<ScrollView horizontal showsHorizontalScrollIndicator={false}>
				<View accessibilityLabel="Tasks table" style={{ width: total }}>
					<View className="flex-row border-b border-border">
						{cols.map((c) => {
							const field = SORTABLE[c[0]];
							const on = !!field && view.sort.f === field;
							return (
								<Pressable
									key={c[0]}
									accessibilityRole="button"
									accessibilityLabel={`Sort by ${c[1]}`}
									disabled={!field}
									onPress={() =>
										field &&
										setView({
											sort: {
												f: field,
												dir: on ? (view.sort.dir === 1 ? -1 : 1) : 1,
											},
										})
									}
									className="h-8 flex-row items-center gap-1 border-r border-border px-2"
									style={{ width: width(c) }}
								>
									<Text
										numberOfLines={1}
										className="font-medium text-xs"
										style={{ color: q.text3 }}
									>
										{c[1]}
									</Text>
									{on && (
										<Icon
											name={
												view.sort.dir > 0
													? "solar:arrow-up-linear"
													: "solar:arrow-down-linear"
											}
											size={11}
											color={q.text3}
										/>
									)}
								</Pressable>
							);
						})}
					</View>
					{groups.map((g) => (
						<View key={g.key}>
							{view.group !== "none" && (
								<View
									className="h-9 flex-row items-center gap-1.5 border-b border-border px-2"
									style={{ backgroundColor: q.surface2 }}
								>
									{g.set.status && <StatusIcon status={g.set.status} />}
									<Text className="font-semibold text-sm text-foreground">
										{g.name}
									</Text>
									<Text
										className="font-medium text-sm"
										style={{ color: q.text3 }}
									>
										{g.tasks.length}
									</Text>
								</View>
							)}
							{g.tasks.map((t) => (
								<View
									key={t.id}
									className="flex-row border-b"
									style={{ borderColor: q.divider }}
								>
									{cols.map((c) => (
										<View
											key={c[0]}
											className="min-h-10 justify-center border-r px-1"
											style={{ width: width(c), borderColor: q.divider }}
										>
											<Cell t={t} col={c[0]} byId={byId} />
										</View>
									))}
								</View>
							))}
						</View>
					))}
					{onNew && (
						<Pressable
							accessibilityRole="button"
							onPress={onNew}
							className="h-10 flex-row items-center gap-1.5 px-2"
						>
							<Icon name="hugeicons:plus-sign" size={14} color={q.text3} />
							<Text className="font-normal text-sm" style={{ color: q.text3 }}>
								New task
							</Text>
						</Pressable>
					)}
				</View>
			</ScrollView>
		</ScrollView>
	);
}

const CELL = "min-h-8 w-full flex-row items-center gap-1.5 rounded-md px-1";

function Dash() {
	const q = useQ();
	return (
		<Text className="font-normal text-sm" style={{ color: q.text3 }}>
			—
		</Text>
	);
}

/** A cell that opens its picker when the task can be changed, plain otherwise. */
function PickCell({
	editable,
	label,
	children,
	picker,
}: {
	editable: boolean;
	label: string;
	children: ReactNode;
	picker: Omit<Parameters<typeof PickPill>[0], "label" | "pill" | "className">;
}) {
	if (!editable) return <View className={CELL}>{children}</View>;
	return (
		<PickPill label={label} className={CELL} pill={children} {...picker} />
	);
}

function Cell({
	t,
	col,
	byId,
}: {
	t: TaskItem;
	col: ColKey;
	byId: Map<string, TaskItem>;
}) {
	const { update, canEdit, openTask, member, project, projects } =
		useTaskView();
	const q = useQ();
	const assignees = useAssigneeItems(t.assigneeIds);
	const editable = canEdit(t.projectId);
	const [renaming, setRenaming] = useState(false);
	const [title, setTitle] = useState(t.name);
	switch (col) {
		case "title":
			return renaming ? (
				<TextInput
					accessibilityLabel="Title"
					value={title}
					onChangeText={setTitle}
					autoFocus
					onBlur={() => {
						setRenaming(false);
						if (title.trim() && title.trim() !== t.name)
							update(t, { title: title.trim() });
					}}
					style={noOutline}
					className="py-0 font-normal text-sm text-foreground"
				/>
			) : (
				<Pressable
					accessibilityRole="link"
					accessibilityHint={editable ? "Hold to rename" : undefined}
					onPress={() => openTask(t.id)}
					onLongPress={() => {
						if (!editable) return;
						setTitle(t.name);
						setRenaming(true);
					}}
					className={CELL}
				>
					<StatusIcon status={t.status} size={13} />
					<Text
						numberOfLines={1}
						className="min-w-0 flex-1 font-medium text-sm text-foreground"
					>
						{t.name}
					</Text>
					<Text
						className="text-[11px]"
						style={{ fontFamily: "PlexMono-Medium", color: q.text3 }}
					>
						{t.key}
					</Text>
				</Pressable>
			);
		case "status":
			return (
				<PickCell
					editable={editable}
					label="Status"
					picker={{
						items: statusItems(t.status),
						onPick: (s) => update(t, { status: s }),
					}}
				>
					<StPill status={t.status} />
				</PickCell>
			);
		case "priority":
			return (
				<PickCell
					editable={editable}
					label="Priority"
					picker={{
						items: priorityItems(t.priority),
						onPick: (p) => update(t, { priority: p }),
					}}
				>
					<PrPill p={t.priority} />
				</PickCell>
			);
		case "assignee": {
			const people = t.assigneeIds.flatMap((id) => member(id) ?? []);
			return (
				<PickCell
					editable={editable}
					label="Assignees"
					picker={{
						search: "Assign to…",
						multi: true,
						items: assignees,
						onPick: (id) =>
							update(t, { assigneeIds: toggleAssignee(t.assigneeIds, id) }),
					}}
				>
					<Faces people={people} />
					<Text
						numberOfLines={1}
						className={`min-w-0 flex-1 font-normal text-sm ${people.length ? "text-foreground" : "text-muted"}`}
					>
						{assigneeLabel(people)}
					</Text>
				</PickCell>
			);
		}
		case "due":
		case "start": {
			const field = col === "due" ? "dueDate" : "startDate";
			const day = t[field];
			const over = col === "due" && isOverdue(t);
			return (
				<PickCell
					editable={editable}
					label={col === "due" ? "Due date" : "Start date"}
					picker={{
						width: 276,
						content: (close) => (
							<DateContent
								value={day}
								onPick={(d) => update(t, { [field]: d })}
								close={close}
							/>
						),
					}}
				>
					{day ? (
						<Text
							className="font-normal text-sm text-foreground"
							style={over ? { color: q.red } : undefined}
						>
							{fmtDay(day)}
						</Text>
					) : (
						<Dash />
					)}
				</PickCell>
			);
		}
		case "labels":
			return (
				<PickCell
					editable={editable}
					label="Labels"
					picker={{
						search: "Filter labels…",
						multi: true,
						items: LABELS.map((l) => ({
							id: l.id,
							name: l.name,
							icon: (
								<View
									className="size-2 rounded-full"
									style={{ backgroundColor: labelColor(q, l.id) }}
								/>
							),
							on: t.labels.includes(l.id),
						})),
						onPick: (id) =>
							update(t, {
								labels: t.labels.includes(id)
									? t.labels.filter((l) => l !== id)
									: [...t.labels, id],
							}),
					}}
				>
					{t.labels.length ? (
						t.labels.map((id) => <Lbl key={id} id={id} />)
					) : (
						<Dash />
					)}
				</PickCell>
			);
		case "deps":
			return (
				<View className={CELL}>
					{t.dependsOn.length ? (
						t.dependsOn.map((id) => {
							const d = byId.get(id);
							return d ? (
								<View
									key={id}
									className="rounded px-1"
									style={{ backgroundColor: q.surface2 }}
								>
									<Text
										className="text-[11px]"
										style={{ fontFamily: "PlexMono-Medium", color: q.text2 }}
									>
										{d.key}
									</Text>
								</View>
							) : null;
						})
					) : (
						<Dash />
					)}
				</View>
			);
		case "estimate":
			return (
				<PickCell
					editable={editable}
					label="Estimate"
					picker={{
						width: 180,
						items: [
							...ESTIMATES.map((e) => ({
								id: e,
								name: e,
								on: t.estimate === e,
							})),
							{ id: "", name: "Clear estimate", separator: true },
						],
						onPick: (id) => update(t, { estimate: id || null }),
					}}
				>
					{t.estimate ? (
						<Text className="font-normal text-sm text-foreground">
							{t.estimate}
						</Text>
					) : (
						<Dash />
					)}
				</PickCell>
			);
		case "created":
			return (
				<View className={CELL}>
					<Text className="font-normal text-sm" style={{ color: q.text2 }}>
						{format(parseISO(t.createdAt), "MMM d")}
					</Text>
				</View>
			);
		case "project": {
			const p = project(t.projectId);
			return (
				<PickCell
					editable={editable && !t.parentId}
					label="Project"
					picker={{
						search: "Move to project…",
						items: projects
							.filter((x) => x.status !== "complete" && canEdit(x.id))
							.map((x) => ({
								id: x.id,
								name: x.title,
								icon: (
									<View
										className="size-2 rounded-sm"
										style={{ backgroundColor: projectColor(x.color) }}
									/>
								),
								on: x.id === t.projectId,
							})),
						onPick: (id) => id !== t.projectId && update(t, { projectId: id }),
					}}
				>
					<View
						className="size-2 rounded-sm"
						style={{ backgroundColor: projectColor(p?.color) }}
					/>
					<Text
						numberOfLines={1}
						className="min-w-0 flex-1 font-normal text-sm text-foreground"
					>
						{p?.title}
					</Text>
				</PickCell>
			);
		}
	}
}
