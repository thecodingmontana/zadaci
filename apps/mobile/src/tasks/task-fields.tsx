import { router } from "expo-router";
import { Button, Spinner, useThemeColor } from "heroui-native";
import { type ReactNode, useEffect, useState } from "react";
import { Text, View } from "react-native";
import {
	type ProjectSummary,
	SET_DEPENDENCIES,
	type SettingsMember,
	START_TIMER,
	STOP_TIMER,
	type TaskDetail,
	type TaskPatch,
} from "@zadaci/shared/graphql/operations";
import { hasRight } from "@zadaci/shared/lib/permissions";
import {
	ESTIMATES,
	LABELS,
	PRIORITIES,
	priority,
	RECURS,
	TASK_STATUSES,
	taskStatus,
} from "@zadaci/shared/lib/tasks";
import { relDay } from "@zadaci/shared/lib/time";
import { toast } from "@zadaci/shared/lib/toast";
import { isOverdue } from "@zadaci/shared/lib/view-engine";
import { Icon, type IconName } from "@/icons";
import { graphql } from "@/lib/api";
import { taskData } from "@/lib/db";
import { useOwner, useRows } from "@/lib/use-data";
import { projectColor } from "@/workspace/parts";
import {
	Av,
	DateContent,
	labelColor,
	PickPill,
	PillIcon,
	PillText,
	PrIcon,
	StatusIcon,
	useQ,
} from "@/workspace/task-bits";

/** What every part of the task page needs: the task, who may change it, and how to save. */
export type TaskCtx = {
	slug: string;
	t: TaskDetail;
	editable: boolean;
	members: SettingsMember[];
	projects: ProjectSummary[];
	/** saves a change to this task (or one of its subtasks), shown at once */
	save: (task: { id: string }, patch: TaskPatch) => Promise<void>;
	/**
	 * Any other edit: `edit` changes the task on screen at once, `send` tells the server. Rejects
	 * (with the task put back) if the server refuses.
	 */
	change: (
		send: () => Promise<unknown>,
		edit?: (t: TaskDetail) => void,
	) => Promise<void>;
	reload: () => Promise<unknown>;
};

const assigneeLabel = (people: { name: string }[]) =>
	people.length === 1
		? (people[0]?.name ?? "")
		: people.length === 2
			? `${people[0]?.name}, ${people[1]?.name}`
			: `${people[0]?.name} +${people.length - 1}`;

const duration = (s: number) => {
	const h = Math.floor(s / 3600);
	const m = Math.floor((s % 3600) / 60);
	return h ? `${h}h ${m}m` : m ? `${m}m` : `${s}s`;
};

/** A pill that only shows its value when the task can't be changed. */
function Still({ children }: { children: ReactNode }) {
	return (
		<View className="h-8 flex-row items-center gap-1.5 self-start rounded-lg px-2">
			{children}
		</View>
	);
}

/** One property row: its icon and name on the left, the value (a picker) on the right. */
function Row({
	icon,
	label,
	children,
}: {
	icon: IconName;
	label: string;
	children: ReactNode;
}) {
	const q = useQ();
	return (
		<View className="min-h-10 flex-row items-center gap-2 py-0.5">
			<View className="w-[108px] flex-row items-center gap-1.5">
				<Icon name={icon} size={14} color={q.text3} />
				<Text className="font-normal text-sm" style={{ color: q.text3 }}>
					{label}
				</Text>
			</View>
			<View className="min-w-0 flex-1 flex-row flex-wrap">{children}</View>
		</View>
	);
}

/** The website's property list (drawer.tsx `dl.kv`): every field, each a picker. */
export function TaskFields(ctx: TaskCtx) {
	const { t, editable, members, projects, save } = ctx;
	const q = useQ();
	const people = t.assigneeIds.flatMap(
		(id) => members.find((m) => m.id === id) ?? [],
	);
	const p = projects.find((x) => x.id === t.projectId);
	const pick = (
		label: string,
		pill: ReactNode,
		rest: Omit<Parameters<typeof PickPill>[0], "label" | "pill">,
	) =>
		editable ? (
			<PickPill label={label} pill={pill} {...rest} />
		) : (
			<Still>{pill}</Still>
		);
	const day = (field: "dueDate" | "startDate", empty: string) => {
		const value = t[field];
		const late = field === "dueDate" && isOverdue(t);
		return pick(
			field === "dueDate" ? "Due date" : "Start date",
			<>
				<PillIcon
					name={
						field === "dueDate"
							? "solar:calendar-linear"
							: "solar:calendar-add-linear"
					}
				/>
				{value ? (
					<Text
						className="font-normal text-sm text-foreground"
						style={late ? { color: q.red } : undefined}
					>
						{relDay(value)}
					</Text>
				) : (
					<PillText empty>{empty}</PillText>
				)}
			</>,
			{
				width: 276,
				content: (close) => (
					<DateContent
						value={value}
						onPick={(d) => save(t, { [field]: d })}
						close={close}
					/>
				),
			},
		);
	};

	return (
		<View className="mt-3">
			<Row icon="solar:record-circle-linear" label="Status">
				{pick(
					"Status",
					<>
						<StatusIcon status={t.status} />
						<PillText>{taskStatus(t.status).name}</PillText>
					</>,
					{
						items: TASK_STATUSES.map((s) => ({
							id: s.id,
							name: s.name,
							icon: <StatusIcon status={s.id} />,
							on: t.status === s.id,
						})),
						onPick: (v) => save(t, { status: v }),
					},
				)}
			</Row>
			<Row icon="solar:chart-2-linear" label="Priority">
				{pick(
					"Priority",
					<>
						<PrIcon p={t.priority} />
						<PillText empty={t.priority === "none"}>
							{priority(t.priority).name}
						</PillText>
					</>,
					{
						items: PRIORITIES.map((x) => ({
							id: x.id,
							name: x.name,
							icon: <PrIcon p={x.id} />,
							on: t.priority === x.id,
						})),
						onPick: (v) => save(t, { priority: v }),
					},
				)}
			</Row>
			<Row icon="solar:users-group-rounded-linear" label="Assignees">
				{pick(
					"Assignees",
					<>
						{people.length ? (
							<View className="flex-row">
								{people.slice(0, 3).map((m, i) => (
									<View key={m.id} style={i ? { marginLeft: -5 } : undefined}>
										<Av name={m.name} image={m.image} />
									</View>
								))}
							</View>
						) : (
							<Av name="" empty />
						)}
						<PillText empty={!people.length}>
							{people.length ? assigneeLabel(people) : "Unassigned"}
						</PillText>
					</>,
					{
						search: "Assign to…",
						multi: true,
						items: [
							{
								id: "",
								name: "Unassigned",
								icon: <Av name="" empty />,
								on: !t.assigneeIds.length,
							},
							...members.map((m) => ({
								id: m.id,
								name: m.isMe ? `${m.name} (you)` : m.name,
								icon: <Av name={m.name} image={m.image} />,
								on: t.assigneeIds.includes(m.id),
							})),
						],
						onPick: (v) =>
							save(t, {
								assigneeIds: !v
									? []
									: t.assigneeIds.includes(v)
										? t.assigneeIds.filter((x) => x !== v)
										: [...t.assigneeIds, v],
							}),
					},
				)}
			</Row>
			<Row icon="solar:calendar-linear" label="Due date">
				{day("dueDate", "No due date")}
			</Row>
			<Row icon="solar:calendar-add-linear" label="Start date">
				{day("startDate", "No start date")}
			</Row>
			<Row icon="solar:folder-linear" label="Project">
				{pick(
					"Project",
					<>
						<View
							className="size-2 rounded-sm"
							style={{ backgroundColor: projectColor(p?.color) }}
						/>
						<PillText>{p?.title ?? "Project"}</PillText>
					</>,
					{
						search: "Move to project…",
						items: projects
							.filter(
								(x) =>
									x.id === t.projectId ||
									(x.status !== "complete" && hasRight(x.myAccess, "edit")),
							)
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
						onPick: (v) => {
							// a subtask stays with its parent
							if (v !== t.projectId && !t.parentId)
								void save(t, { projectId: v });
						},
					},
				)}
			</Row>
			<Row icon="solar:tag-linear" label="Labels">
				{pick(
					"Labels",
					t.labels.length ? (
						t.labels.map((id) => (
							<View key={id} className="flex-row items-center gap-1">
								<View
									className="size-1.5 rounded-full"
									style={{ backgroundColor: labelColor(q, id) }}
								/>
								<PillText>{LABELS.find((l) => l.id === id)?.name}</PillText>
							</View>
						))
					) : (
						<>
							<PillIcon name="solar:tag-linear" />
							<PillText empty>Add labels</PillText>
						</>
					),
					{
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
							save(t, {
								labels: t.labels.includes(id)
									? t.labels.filter((l) => l !== id)
									: [...t.labels, id],
							}),
					},
				)}
			</Row>
			<Row icon="solar:repeat-linear" label="Repeat">
				{pick(
					"Repeat",
					<>
						<PillIcon name="solar:repeat-linear" />
						<PillText empty={!t.recur}>{t.recur ?? "Does not repeat"}</PillText>
					</>,
					{
						width: 200,
						items: [
							{ id: "", name: "Does not repeat", on: !t.recur },
							...RECURS.map((r) => ({ id: r, name: r, on: t.recur === r })),
						],
						onPick: (id) => save(t, { recur: id || null }),
					},
				)}
			</Row>
			<Row icon="solar:stopwatch-linear" label="Estimate">
				{pick(
					"Estimate",
					<>
						<PillIcon name="solar:stopwatch-linear" />
						<PillText empty={!t.estimate}>
							{t.estimate ?? "Add estimate"}
						</PillText>
					</>,
					{
						width: 200,
						items: [
							...ESTIMATES.map((e) => ({
								id: e,
								name: e,
								on: t.estimate === e,
							})),
							{ id: "", name: "Clear estimate", on: false, separator: true },
						],
						onPick: (id) => save(t, { estimate: id || null }),
					},
				)}
			</Row>
			<Row icon="solar:clock-circle-linear" label="Time">
				<TimeCell {...ctx} />
			</Row>
			{!t.parentId && (
				<Row icon="solar:routing-2-linear" label="Blocked by">
					<DepsCell {...ctx} />
				</Row>
			)}
		</View>
	);
}

/** Time logged on the task, with your own timer (one runs at a time per person). */
function TimeCell({ slug, t, editable, change }: TaskCtx) {
	const q = useQ();
	const onAccent = useThemeColor("accent-foreground");
	const running = t.myTimerStartedAt;
	const [busy, setBusy] = useState(false);
	// the server's total counts up to when it was fetched; a running timer adds on from there
	const [loadedAt, setLoadedAt] = useState(() => Date.now());
	const [now, setNow] = useState(loadedAt);
	useEffect(() => {
		const at = Date.now();
		setLoadedAt(at);
		setNow(at);
	}, [t.timeSpent, running]);
	useEffect(() => {
		if (!running) return;
		const id = setInterval(() => setNow(Date.now()), 1000);
		return () => clearInterval(id);
	}, [running]);
	const total =
		t.timeSpent + (running ? Math.floor((now - loadedAt) / 1000) : 0);
	async function flip() {
		setBusy(true);
		try {
			await change(
				() =>
					running
						? graphql(STOP_TIMER, { slug })
						: graphql(START_TIMER, { slug, taskId: t.id }),
				(d) => {
					if (d.myTimerStartedAt)
						d.timeSpent += Math.floor(
							(Date.now() - Date.parse(d.myTimerStartedAt)) / 1000,
						);
					d.myTimerStartedAt = d.myTimerStartedAt
						? null
						: new Date().toISOString();
				},
			);
		} catch (error) {
			toast.error("Couldn't change the timer", {
				desc: (error as Error).message,
			});
		}
		setBusy(false);
	}
	return (
		<View className="flex-row items-center gap-2 px-2">
			<Text
				className="font-normal text-sm text-foreground"
				style={{
					fontVariant: ["tabular-nums"],
					...(!total && { color: q.text3 }),
				}}
			>
				{total ? duration(total) : "Nothing logged"}
			</Text>
			{editable && (
				<Button
					size="sm"
					variant={running ? "secondary" : "ghost"}
					isDisabled={busy}
					onPress={flip}
				>
					{busy ? (
						<Spinner size="sm" color={running ? undefined : onAccent} />
					) : (
						<Icon
							name={
								running
									? "solar:stop-circle-linear"
									: "solar:play-circle-linear"
							}
							size={14}
							color={q.text2}
						/>
					)}
					<Button.Label>{running ? "Stop" : "Start timer"}</Button.Label>
				</Button>
			)}
		</View>
	);
}

/** "Blocked by": other tasks in the same project. */
function DepsCell({ slug, t, editable, change }: TaskCtx) {
	const owner = useOwner();
	const siblings = (
		useRows(owner ? taskData(owner, slug, t.projectId).tasks : null).rows ?? []
	).filter((x) => x.id !== t.id);
	const deps = siblings.filter((x) => t.dependsOn.includes(x.id));
	const pill = deps.length ? (
		<View className="gap-0.5 py-1">
			{deps.map((d) => (
				<View key={d.id} className="flex-row items-center gap-1.5">
					<Text className="font-mono text-xs text-muted">{d.key}</Text>
					<Text
						numberOfLines={1}
						className="max-w-[170px] font-normal text-sm text-foreground"
					>
						{d.name}
					</Text>
				</View>
			))}
		</View>
	) : (
		<>
			<PillIcon name="solar:routing-2-linear" />
			<PillText empty>None</PillText>
		</>
	);
	if (!editable) return <Still>{pill}</Still>;
	return (
		<PickPill
			label="Blocked by"
			width={300}
			className="min-h-8 flex-row items-center gap-1.5 rounded-lg border border-border px-2"
			search="Blocked by…"
			multi
			pill={pill}
			items={siblings.map((x) => ({
				id: x.id,
				name: `${x.key}  ${x.name}`,
				icon: <StatusIcon status={x.status} />,
				on: t.dependsOn.includes(x.id),
			}))}
			onPick={(id) =>
				void toast
					.promise(
						change(
							() =>
								graphql(SET_DEPENDENCIES, {
									slug,
									id: t.id,
									dependsOn: t.dependsOn.includes(id)
										? t.dependsOn.filter((d) => d !== id)
										: [...t.dependsOn, id],
								}),
							(d) => {
								d.dependsOn = d.dependsOn.includes(id)
									? d.dependsOn.filter((x) => x !== id)
									: [...d.dependsOn, id];
							},
						),
						{
							loading: "Updating dependencies…",
							success: "Dependencies updated",
							error: "Couldn't update dependencies",
						},
					)
					.catch(() => {})
			}
		/>
	);
}

/** The project pill at the top (or "Parent task" for a subtask), as the drawer's header. */
export function Breadcrumb({ t, projects }: Pick<TaskCtx, "t" | "projects">) {
	const q = useQ();
	const p = projects.find((x) => x.id === t.projectId);
	if (t.parentId)
		return (
			<Button
				size="sm"
				variant="ghost"
				onPress={() =>
					router.push({
						pathname: "/task/[id]",
						params: { id: t.parentId as string },
					})
				}
			>
				<Icon name="solar:arrow-left-linear" size={14} color={q.text2} />
				<Button.Label>Parent task</Button.Label>
			</Button>
		);
	if (!p) return null;
	return (
		<Button
			size="sm"
			variant="ghost"
			onPress={() => router.push({ pathname: "/p/[id]", params: { id: p.id } })}
		>
			<View
				className="size-2 rounded-sm"
				style={{ backgroundColor: projectColor(p.color) }}
			/>
			<Button.Label numberOfLines={1}>{p.title}</Button.Label>
		</Button>
	);
}
