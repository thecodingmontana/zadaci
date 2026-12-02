import type { ReactNode } from "react";
import { Text, View } from "react-native";
import type { TaskItem } from "@zadaci/shared/graphql/operations";
import {
	LABELS,
	label,
	PRIORITIES,
	priority,
	TASK_STATUSES,
	taskStatus,
} from "@zadaci/shared/lib/tasks";
import { relDay } from "@zadaci/shared/lib/time";
import { isOverdue } from "@zadaci/shared/lib/view-engine";
import { Icon } from "@/icons";
import { projectColor } from "@/workspace/parts";
import {
	Av,
	DateContent,
	labelColor,
	PickPill,
	PillText,
	PrIcon,
	StatusIcon,
	useQ,
} from "@/workspace/task-bits";
import { useTaskView } from "./context";

// Editable task cells (the website's tasks/cells.tsx and bits.tsx): a pill that opens its picker,
// or the same pill, still, when the viewer can't edit the task.

/** The website's .pillbtn: a small borderless pill. */
export const PILL = "h-7 flex-row items-center gap-1.5 rounded-md px-1.5";

/** The pill as it looks to someone who can't change it. */
export function Static({ children }: { children: ReactNode }) {
	return <View className={PILL}>{children}</View>;
}

export const StPill = ({ status }: { status: string }) => (
	<>
		<StatusIcon status={status} />
		<PillText>{taskStatus(status).name}</PillText>
	</>
);

export const PrPill = ({ p }: { p: string }) => (
	<>
		<PrIcon p={p} />
		<PillText empty={p === "none"}>{priority(p).name}</PillText>
	</>
);

/** A label: its colour dot and name. */
export function Lbl({ id }: { id: string }) {
	const q = useQ();
	const l = label(id);
	if (!l) return null;
	return (
		<View
			className="h-5 flex-row items-center gap-1 rounded-md border px-1.5"
			style={{ borderColor: q.borderStrong }}
		>
			<View
				className="size-1.5 rounded-full"
				style={{ backgroundColor: labelColor(q, id) }}
			/>
			<Text className="font-normal text-xs text-foreground">{l.name}</Text>
		</View>
	);
}

export const statusItems = (value: string) =>
	TASK_STATUSES.map((s, i) => ({
		id: s.id,
		name: s.name,
		icon: <StatusIcon status={s.id} />,
		on: value === s.id,
		kbd: String(i + 1),
	}));

export const priorityItems = (value: string) =>
	PRIORITIES.map((x) => ({
		id: x.id,
		name: x.name,
		icon: <PrIcon p={x.id} />,
		on: value === x.id,
	}));

export function CellStatus({ t }: { t: TaskItem }) {
	const { update, canEdit } = useTaskView();
	const body = <StPill status={t.status} />;
	if (!canEdit(t.projectId)) return <Static>{body}</Static>;
	return (
		<PickPill
			label={`Status: ${taskStatus(t.status).name}`}
			className={PILL}
			pill={body}
			items={statusItems(t.status)}
			onPick={(status) => update(t, { status })}
		/>
	);
}

export function CellPrio({ t }: { t: TaskItem }) {
	const { update, canEdit } = useTaskView();
	const body = <PrPill p={t.priority} />;
	if (!canEdit(t.projectId)) return <Static>{body}</Static>;
	return (
		<PickPill
			label={`Priority: ${priority(t.priority).name}`}
			className={PILL}
			pill={body}
			items={priorityItems(t.priority)}
			onPick={(p) => update(t, { priority: p })}
		/>
	);
}

/** The members behind these ids (unknown ones left out). */
export function useAssignees(ids: string[]) {
	const { member } = useTaskView();
	return ids.flatMap((id) => {
		const m = member(id);
		return m ? [m] : [];
	});
}

/** "Amina", "Amina, Brian" or "Amina +2". */
export const assigneeLabel = (people: { name: string }[]) =>
	!people.length
		? "Unassigned"
		: people.length === 1
			? (people[0]?.name ?? "")
			: people.length === 2
				? `${people[0]?.name}, ${people[1]?.name}`
				: `${people[0]?.name} +${people.length - 1}`;

/** Everyone's avatar side by side, or the grey empty circle. */
export function Faces({
	people,
	max = 3,
}: {
	people: { id: string; name: string; image: string | null }[];
	max?: number;
}) {
	if (!people.length) return <Av name="" empty />;
	return (
		<View className="flex-row">
			{people.slice(0, max).map((m, i) => (
				<View key={m.id} style={i ? { marginLeft: -5 } : undefined}>
					<Av name={m.name} image={m.image} />
				</View>
			))}
		</View>
	);
}

/** The assignee picker's list: Unassigned, then everyone, ticked when assigned. */
export function useAssigneeItems(ids: string[]) {
	const { members } = useTaskView();
	return [
		{
			id: "",
			name: "Unassigned",
			icon: <Av name="" empty />,
			on: !ids.length,
		},
		...members.map((m) => ({
			id: m.id,
			name: m.isMe ? `${m.name} (you)` : m.name,
			icon: <Av name={m.name} image={m.image} />,
			on: ids.includes(m.id),
		})),
	];
}

/** Picking "" clears; picking someone adds or removes them. */
export const toggleAssignee = (ids: string[], id: string) =>
	!id ? [] : ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];

export function CellAssignee({ t }: { t: TaskItem }) {
	const { update, canEdit } = useTaskView();
	const people = useAssignees(t.assigneeIds);
	const items = useAssigneeItems(t.assigneeIds);
	// avatars only when someone's assigned, as on the website
	const body = people.length ? (
		<Faces people={people} max={5} />
	) : (
		<>
			<Faces people={people} />
			<PillText empty>{assigneeLabel(people)}</PillText>
		</>
	);
	if (!canEdit(t.projectId)) return <Static>{body}</Static>;
	return (
		<PickPill
			label={`Assignees: ${assigneeLabel(people)}`}
			className={PILL}
			search="Assign to…"
			multi
			pill={body}
			items={items}
			onPick={(id) =>
				update(t, { assigneeIds: toggleAssignee(t.assigneeIds, id) })
			}
		/>
	);
}

export function CellDue({
	t,
	field = "dueDate",
}: {
	t: TaskItem;
	field?: "dueDate" | "startDate";
}) {
	const { update, canEdit } = useTaskView();
	const q = useQ();
	const day = t[field];
	const over = field === "dueDate" && isOverdue(t);
	const body = (
		<>
			<Icon
				name="solar:calendar-linear"
				size={13}
				color={over ? q.red : day ? q.text2 : q.text3}
			/>
			{day && !over ? (
				<PillText>{relDay(day)}</PillText>
			) : (
				<Text
					numberOfLines={1}
					className="font-normal text-sm"
					style={{ color: over ? q.red : q.text3 }}
				>
					{day ? relDay(day) : "Set date"}
				</Text>
			)}
		</>
	);
	if (!canEdit(t.projectId)) return <Static>{body}</Static>;
	return (
		<PickPill
			label={field === "dueDate" ? "Due date" : "Start date"}
			className={PILL}
			width={276}
			pill={body}
			content={(close) => (
				<DateContent
					value={day}
					onPick={(d) => update(t, { [field]: d })}
					close={close}
				/>
			)}
		/>
	);
}

export function CellLabels({ t, wrap }: { t: TaskItem; wrap?: boolean }) {
	const { update, canEdit } = useTaskView();
	const q = useQ();
	const shown = wrap ? t.labels : t.labels.slice(0, 2);
	const body = t.labels.length ? (
		<View className={`flex-row items-center gap-1 ${wrap ? "flex-wrap" : ""}`}>
			{shown.map((id) => (
				<Lbl key={id} id={id} />
			))}
			{t.labels.length > shown.length && (
				<Text className="font-normal text-[11px]" style={{ color: q.text3 }}>
					+{t.labels.length - shown.length}
				</Text>
			)}
		</View>
	) : (
		<>
			<Icon name="solar:tag-linear" size={13} color={q.text3} />
			<PillText empty>{wrap ? "Add labels" : "Add"}</PillText>
		</>
	);
	if (!canEdit(t.projectId)) return <Static>{body}</Static>;
	return (
		<PickPill
			label="Labels"
			className={
				wrap ? "min-h-7 flex-row items-center rounded-md px-1.5 py-1" : PILL
			}
			search="Filter labels…"
			multi
			pill={body}
			items={LABELS.map((l) => ({
				id: l.id,
				name: l.name,
				icon: (
					<View
						className="size-2 rounded-full"
						style={{ backgroundColor: labelColor(q, l.id) }}
					/>
				),
				on: t.labels.includes(l.id),
			}))}
			onPick={(id) =>
				update(t, {
					labels: t.labels.includes(id)
						? t.labels.filter((l) => l !== id)
						: [...t.labels, id],
				})
			}
		/>
	);
}

export function CellProject({ t }: { t: TaskItem }) {
	const { update, canEdit, project, projects } = useTaskView();
	const p = project(t.projectId);
	const body = (
		<>
			<View
				className="size-2 rounded-sm"
				style={{ backgroundColor: projectColor(p?.color) }}
			/>
			<PillText>{p?.title ?? "Project"}</PillText>
		</>
	);
	// a subtask stays with its parent's project
	if (!canEdit(t.projectId) || t.parentId) return <Static>{body}</Static>;
	return (
		<PickPill
			label="Project"
			className={PILL}
			search="Move to project…"
			pill={body}
			items={projects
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
				}))}
			onPick={(projectId) =>
				projectId !== t.projectId && update(t, { projectId })
			}
		/>
	);
}
