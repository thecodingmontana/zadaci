import { Button, Spinner, useThemeColor } from "heroui-native";
import { type ReactNode, useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import {
	type ActivityItem,
	ADD_MILESTONE,
	DELETE_MILESTONE,
	type ProjectDetail,
	type ProjectStats,
	type SettingsMember,
	type SettingsTeam,
	UPDATE_PROJECT,
} from "@zadaci/shared/graphql/operations";
import { hasRight } from "@zadaci/shared/lib/permissions";
import { PSTAT, pstat } from "@zadaci/shared/lib/projects";
import { isClosed, TASK_STATUSES } from "@zadaci/shared/lib/tasks";
import { daysUntil, fmtDay } from "@zadaci/shared/lib/time";
import { toast } from "@zadaci/shared/lib/toast";
import { isOverdue } from "@zadaci/shared/lib/view-engine";
import { Icon, iconOf, type IconName } from "@/icons";
import { graphql } from "@/lib/api";
import { openTask } from "@/tasks/context";
import { projectColor, useProjectStatus } from "@/workspace/parts";
import {
	Av,
	DateContent,
	noOutline,
	PickPill,
	PillIcon,
	PillText,
	StatusIcon,
	useQ,
} from "@/workspace/task-bits";
import { ActivityLine } from "./activity";
import { Refresh } from "@/workspace/refresh";

/** An edit to the project on its page: shown at once, put back (rejecting) if the server refuses. */
export type ProjectChange = (
	send: () => Promise<unknown>,
	edit?: (p: ProjectDetail) => void,
) => Promise<void>;

// The project's Overview tab, as the website's (components/projects/overview.tsx): About,
// Progress and Coming up, then Details, Milestones and Recent activity, one column on a phone.

/** A bordered panel with a heading and an action on the right (the website's .panel). */
function Panel({
	title,
	action,
	children,
}: {
	title: string;
	action?: ReactNode;
	children: ReactNode;
}) {
	return (
		<View className="overflow-hidden rounded-2xl border border-border bg-surface">
			<View className="min-h-12 flex-row items-center justify-between gap-2 px-4 pt-3 pb-2">
				<Text className="font-semibold text-[14px] text-foreground">
					{title}
				</Text>
				{action}
			</View>
			{children}
		</View>
	);
}

function Ghost({
	label,
	icon,
	onPress,
}: {
	label: string;
	icon?: IconName;
	onPress: () => void;
}) {
	const q = useQ();
	return (
		<Pressable
			accessibilityRole="button"
			onPress={onPress}
			hitSlop={6}
			className="flex-row items-center gap-1.5 px-2 py-1"
		>
			{icon && <Icon name={icon} size={13} color={q.text2} />}
			<Text className="font-medium text-sm" style={{ color: q.text2 }}>
				{label}
			</Text>
		</Pressable>
	);
}

export function ProjectOverview({
	slug,
	project,
	stats,
	members,
	teams,
	activity,
	onEdit,
	onShare,
	refreshing,
	onRefresh,
	change,
}: {
	slug: string;
	project: ProjectDetail;
	stats?: ProjectStats;
	members: SettingsMember[];
	teams: SettingsTeam[];
	activity: ActivityItem[];
	onEdit: () => void;
	onShare: () => void;
	refreshing: boolean;
	onRefresh: () => void;
	change: ProjectChange;
}) {
	const q = useQ();
	const accent = useThemeColor("accent");
	const statusOf = useProjectStatus();
	const canEdit = hasRight(project.myAccess, "edit");
	const total = stats?.total ?? 0;
	const done = stats?.done ?? 0;
	const pct = total ? Math.round((done / total) * 100) : 0;
	const count = (status: string) =>
		stats?.statusCounts.find((c) => c.status === status)?.count ?? 0;
	const soon = project.tasks
		.filter((t) => !isClosed(t.status) && t.dueDate)
		.sort((a, b) => (a.dueDate ?? "").localeCompare(b.dueDate ?? ""))
		.slice(0, 6);
	const lead = members.find((m) => m.id === project.leadId);
	const team = teams.find((t) => t.id === project.teamId);
	const left = project.dueDate ? daysUntil(project.dueDate) : null;
	// counted here so "today" is the viewer's day, like the task lists
	const overdue = project.tasks.filter((t) => isOverdue(t)).length;
	const st = statusOf(project.status);

	const setStatus = (status: string) =>
		void change(
			() =>
				graphql(UPDATE_PROJECT, {
					slug,
					projectId: project.id,
					input: { status },
				}),
			(p) => {
				p.status = status;
			},
		).catch((error: Error) =>
			toast.error("Couldn't change the status", { desc: error.message }),
		);

	const row = (icon: IconName, label: string, value: ReactNode) => (
		<View className="min-h-10 flex-row items-center gap-3 py-1">
			<View className="w-24 flex-row items-center gap-1.5">
				<Icon name={icon} size={14} color={q.text3} />
				<Text className="font-normal text-sm" style={{ color: q.text2 }}>
					{label}
				</Text>
			</View>
			<View className="min-w-0 flex-1 flex-row">{value}</View>
		</View>
	);
	const pill = "h-8 flex-row items-center gap-1.5 rounded-lg px-2";
	const statusPill = (
		<>
			<View
				className="size-2 rounded-full"
				style={{ backgroundColor: st.color }}
			/>
			<PillText>{st.name}</PillText>
		</>
	);

	return (
		<ScrollView
			contentContainerClassName="gap-4 px-4 pt-4 pb-10"
			refreshControl={
				<Refresh
					refreshing={refreshing}
					onRefresh={onRefresh}
					tintColor={accent}
					colors={[accent]}
				/>
			}
		>
			<Panel
				title="About"
				action={
					canEdit && (
						<Ghost label="Edit" icon="solar:pen-linear" onPress={onEdit} />
					)
				}
			>
				<Text
					className="px-4 pb-4 font-normal text-sm leading-6 text-foreground"
					style={project.description ? undefined : { color: q.text3 }}
				>
					{project.description || "No description yet."}
				</Text>
			</Panel>

			<Panel
				title="Progress"
				action={
					<Text className="font-normal text-xs" style={{ color: q.text3 }}>
						{done} of {total} tasks done
					</Text>
				}
			>
				<View className="gap-3 px-4 pb-4">
					<View className="flex-row flex-wrap items-baseline gap-2.5">
						<Text
							className="font-semibold text-[28px] text-foreground"
							style={{ letterSpacing: -0.8 }}
						>
							{pct}%
						</Text>
						{left !== null && project.dueDate && (
							<Text className="font-normal text-sm" style={{ color: q.text2 }}>
								{left >= 0
									? `${left} days until ${fmtDay(project.dueDate)}`
									: `Ended ${fmtDay(project.dueDate)}`}
							</Text>
						)}
						{!!overdue && (
							<View
								className="flex-row items-center gap-1 self-center rounded-md px-1.5 py-0.5"
								style={{ backgroundColor: `${q.red}1f` }}
							>
								<Icon name="solar:alarm-linear" size={11} color={q.red} />
								<Text className="font-medium text-xs" style={{ color: q.red }}>
									{overdue} overdue
								</Text>
							</View>
						)}
					</View>
					{/* only statuses with tasks: an empty one would still take its gap */}
					<View
						className="h-2 flex-row gap-0.5 overflow-hidden rounded-full"
						style={{ backgroundColor: q.surface2 }}
					>
						{TASK_STATUSES.filter((s) => count(s.id) > 0).map((s) => (
							<View
								key={s.id}
								style={{
									width: `${(count(s.id) / Math.max(total, 1)) * 100}%`,
									backgroundColor: q[s.st],
								}}
							/>
						))}
					</View>
					<View className="flex-row flex-wrap gap-x-3.5 gap-y-1.5">
						{TASK_STATUSES.map((s) => (
							<View key={s.id} className="flex-row items-center gap-1.5">
								<StatusIcon status={s.id} size={12} />
								<Text
									className="font-normal text-xs"
									style={{ color: q.text2 }}
								>
									{s.name}
								</Text>
								<Text className="font-semibold text-xs text-foreground">
									{count(s.id)}
								</Text>
							</View>
						))}
					</View>
				</View>
			</Panel>

			<Panel title="Coming up">
				{soon.length ? (
					soon.map((t) => (
						<Pressable
							key={t.id}
							accessibilityRole="button"
							onPress={() => openTask(t.id)}
							className="min-h-[38px] flex-row items-center gap-3 border-t border-border px-4 py-2.5"
						>
							<StatusIcon status={t.status} />
							<Text
								numberOfLines={1}
								className="min-w-0 flex-1 font-normal text-[14px] text-foreground"
							>
								{t.name}
							</Text>
							<Text
								className="font-normal text-xs"
								style={{
									color:
										t.dueDate && daysUntil(t.dueDate) < 0 ? q.red : q.text3,
								}}
							>
								{fmtDay(t.dueDate)}
							</Text>
						</Pressable>
					))
				) : (
					<View className="items-center gap-1.5 border-t border-border px-6 py-6">
						<View
							className="mb-1 size-10 items-center justify-center rounded-xl"
							style={{ backgroundColor: q.surface2 }}
						>
							<Icon
								name="solar:check-circle-linear"
								size={20}
								color={q.text3}
							/>
						</View>
						<Text className="font-semibold text-sm text-foreground">
							Nothing scheduled
						</Text>
						<Text className="font-normal text-xs" style={{ color: q.text3 }}>
							Tasks with due dates will show up here.
						</Text>
					</View>
				)}
			</Panel>

			<Panel title="Details">
				<View className="px-4 pb-3">
					{row(
						"solar:record-circle-linear",
						"Status",
						canEdit ? (
							<PickPill
								label="Project status"
								className={pill}
								pill={statusPill}
								width={200}
								items={Object.keys(PSTAT).map((k) => ({
									id: k,
									name: pstat(k).name,
									on: project.status === k,
									icon: (
										<View
											className="size-2 rounded-full"
											style={{ backgroundColor: statusOf(k).color }}
										/>
									),
								}))}
								onPick={(k) => void setStatus(k)}
							/>
						) : (
							<View className={pill}>{statusPill}</View>
						),
					)}
					{row(
						"solar:user-linear",
						"Lead",
						<View className={pill}>
							{lead ? (
								<>
									<Av name={lead.name} image={lead.image} />
									<PillText>{lead.name}</PillText>
								</>
							) : (
								<PillText empty>No lead</PillText>
							)}
						</View>,
					)}
					{row(
						"solar:users-group-rounded-linear",
						"Team",
						<View className={pill}>
							{team ? (
								<>
									<Icon
										name={iconOf(
											team.icon ?? "icon-[solar--users-group-rounded-linear]",
										)}
										size={13}
										color={q.text2}
									/>
									<PillText>{team.name}</PillText>
								</>
							) : (
								<PillText empty>No team</PillText>
							)}
						</View>,
					)}
					{row(
						"solar:calendar-linear",
						"Start",
						<View className={pill}>
							<PillText empty={!project.startDate}>
								{fmtDay(project.startDate, true)}
							</PillText>
						</View>,
					)}
					{row(
						"solar:flag-linear",
						"Due",
						<View className={pill}>
							<PillText empty={!project.dueDate}>
								{fmtDay(project.dueDate, true)}
							</PillText>
						</View>,
					)}
					{row(
						"solar:user-plus-linear",
						"Members",
						<Pressable
							accessibilityRole="button"
							accessibilityLabel={`${project.members.length} members, share`}
							onPress={onShare}
							className={pill}
						>
							<View className="flex-row">
								{project.members.slice(0, 6).map((m, i) => (
									<View
										key={m.memberId}
										style={i ? { marginLeft: -5 } : undefined}
									>
										<Av name={m.name} image={m.image} />
									</View>
								))}
							</View>
							<Text className="font-normal text-sm" style={{ color: q.text3 }}>
								{project.members.length}
							</Text>
						</Pressable>,
					)}
				</View>
			</Panel>

			<Milestones
				slug={slug}
				project={project}
				canEdit={canEdit}
				change={change}
			/>

			<Panel title="Recent activity">
				<View className="px-4 pb-3">
					{activity.length ? (
						activity.slice(0, 6).map((a) => <ActivityLine key={a.id} a={a} />)
					) : (
						<Text className="font-normal text-sm" style={{ color: q.text3 }}>
							No activity yet
						</Text>
					)}
				</View>
			</Panel>
		</ScrollView>
	);
}

/** Diamonds by date (green once passed); editors can add and remove them. */
function Milestones({
	slug,
	project,
	canEdit,
	change,
}: {
	slug: string;
	project: ProjectDetail;
	canEdit: boolean;
	change: ProjectChange;
}) {
	const q = useQ();
	const onAccent = useThemeColor("accent-foreground");
	const [adding, setAdding] = useState(false);
	const [name, setName] = useState("");
	const [date, setDate] = useState("");
	const [busy, setBusy] = useState(false);

	async function submit() {
		const title = name.trim();
		if (!title || !date) return;
		setBusy(true);
		try {
			const saving = change(
				() =>
					graphql(ADD_MILESTONE, {
						slug,
						projectId: project.id,
						name: title,
						date,
					}),
				(p) => {
					p.milestones.push({ id: `new-${Date.now()}`, name: title, date });
					p.milestones.sort((a, b) => a.date.localeCompare(b.date));
				},
			);
			setName("");
			setDate("");
			setAdding(false);
			await saving;
		} catch (error) {
			toast.error("Couldn't add the milestone", {
				desc: (error as Error).message,
			});
		}
		setBusy(false);
	}

	return (
		<Panel
			title="Milestones"
			action={
				canEdit &&
				!adding && (
					<Ghost
						label="Add"
						icon="hugeicons:plus-sign"
						onPress={() => setAdding(true)}
					/>
				)
			}
		>
			<View className="px-4 pb-3">
				{project.milestones.map((m) => {
					const passed = daysUntil(m.date) < 0;
					return (
						<View key={m.id} className="h-9 flex-row items-center gap-2.5">
							<View
								className="mx-1 size-[9px] rounded-[2px]"
								style={{
									transform: [{ rotate: "45deg" }],
									backgroundColor: passed
										? q.green
										: projectColor(project.color),
								}}
							/>
							<Text
								numberOfLines={1}
								className="min-w-0 flex-1 font-normal text-[12.5px] text-foreground"
								style={passed ? { color: q.text3 } : undefined}
							>
								{m.name}
							</Text>
							<Text className="font-normal text-xs" style={{ color: q.text2 }}>
								{fmtDay(m.date)}
							</Text>
							{canEdit && (
								<Pressable
									accessibilityRole="button"
									accessibilityLabel={`Remove ${m.name}`}
									hitSlop={8}
									onPress={() =>
										void change(
											() =>
												graphql(DELETE_MILESTONE, {
													slug,
													projectId: project.id,
													id: m.id,
												}),
											(p) => {
												p.milestones = p.milestones.filter(
													(x) => x.id !== m.id,
												);
											},
										).catch((error: Error) =>
											toast.error("Couldn't remove the milestone", {
												desc: error.message,
											}),
										)
									}
								>
									<Icon
										name="solar:close-circle-linear"
										size={14}
										color={q.text3}
									/>
								</Pressable>
							)}
						</View>
					);
				})}
				{!project.milestones.length && !adding && (
					<Text className="font-normal text-sm" style={{ color: q.text3 }}>
						No milestones yet
					</Text>
				)}
				{adding && (
					<View className="mt-1.5 gap-2">
						<TextInput
							accessibilityLabel="Milestone name"
							placeholder="Milestone name"
							placeholderTextColor={q.text3}
							value={name}
							onChangeText={setName}
							maxLength={255}
							autoFocus
							style={noOutline}
							className="h-10 rounded-lg border border-border bg-field px-3 font-normal text-sm text-foreground"
						/>
						<View className="flex-row items-center gap-2">
							<PickPill
								label="Milestone date"
								width={276}
								className="h-9 flex-1 flex-row items-center gap-1.5 rounded-lg border border-border bg-field px-3"
								pill={
									<>
										<PillIcon name="solar:calendar-linear" />
										<PillText empty={!date}>
											{date ? fmtDay(date, true) : "Date"}
										</PillText>
									</>
								}
								content={(close) => (
									<DateContent
										value={date}
										onPick={(d) => setDate(d ?? "")}
										close={close}
									/>
								)}
							/>
							<Button
								size="sm"
								onPress={submit}
								isDisabled={!name.trim() || !date || busy}
							>
								{busy ? (
									<Spinner size="sm" color={onAccent} />
								) : (
									<Button.Label>Save</Button.Label>
								)}
							</Button>
							<Button
								size="sm"
								variant="ghost"
								onPress={() => setAdding(false)}
							>
								<Button.Label>Cancel</Button.Label>
							</Button>
						</View>
					</View>
				)}
			</View>
		</Panel>
	);
}
