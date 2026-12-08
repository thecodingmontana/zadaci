import { router } from "expo-router";
import { Button, Skeleton, useThemeColor } from "heroui-native";
import { useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { ACTIVITY, type TaskItem } from "@zadaci/shared/graphql/operations";
import { hasRight } from "@zadaci/shared/lib/permissions";
import { isClosed } from "@zadaci/shared/lib/tasks";
import { ago } from "@zadaci/shared/lib/time";
import { isOverdue, sortTasks } from "@zadaci/shared/lib/view-engine";
import { differenceInCalendarDays, parseISO } from "date-fns";
import { Icon, iconOf } from "@/icons";
import { authClient } from "@/lib/auth";
import { useQuery } from "@/lib/query";
import { openOnWebsite } from "@/lib/website";
import { useWorkspace } from "@/lib/workspaces";
import {
	Empty,
	SkeletonRows,
	projectColor,
	Segments,
	useProjectStatus,
} from "@/workspace/parts";
import { Page, PageHead } from "@/workspace/shell";
import { Av, PrIcon, StatusIcon, useQ } from "@/workspace/task-bits";
import { useTasks } from "@/workspace/tasks";
import { useProjectsData } from "@/workspace/data";

const WEEK_MS = 7 * 86_400_000;
type Tab = "upcoming" | "overdue" | "completed";

/** A bordered panel with a heading and an action on the right (the website's .panel). */
function Panel({
	title,
	action,
	children,
}: {
	title: string;
	action?: React.ReactNode;
	children: React.ReactNode;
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

function GhostLink({
	label,
	icon,
	onPress,
}: {
	label: string;
	icon?: "solar:calendar-linear";
	onPress: () => void;
}) {
	const q = useQ();
	return (
		<Pressable
			accessibilityRole="link"
			onPress={onPress}
			className="flex-row items-center gap-1.5 px-2 py-1"
			hitSlop={6}
		>
			{icon && <Icon name={icon} size={13} color={q.text2} />}
			<Text className="font-medium text-sm" style={{ color: q.text2 }}>
				{label}
			</Text>
		</Pressable>
	);
}

/** The workspace's home, as the website's (routes/_authed/w/$slug/index.tsx). */
export default function Home() {
	const slug = useWorkspace();
	const user = authClient.useSession().data?.user;
	const t = useTasks(slug);
	const pj = useProjectsData(slug);
	const feed = useQuery(ACTIVITY, slug ? { slug, filter: "all" } : null);
	const q = useQ();
	const statusOf = useProjectStatus();
	const muted = useThemeColor("muted");
	const accent = useThemeColor("accent");
	const onAccent = useThemeColor("accent-foreground");
	const [tab, setTab] = useState<Tab>("upcoming");
	const refresh = () =>
		Promise.all([t.refresh(), pj.refresh(), feed.refresh()]);
	const projects = pj.data?.workspace;

	const now = new Date();
	const h = now.getHours();
	const greet =
		h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
	const title = `${greet}, ${user?.name.split(" ")[0] ?? ""}`;
	const date = now.toLocaleDateString("en-US", {
		weekday: "long",
		month: "long",
		day: "numeric",
	});

	// the page's frame shows at once; only what comes from the server waits, in place
	const loading = !t.ws || !projects;
	const failed = t.error ?? pj.error;

	const tasks = t.tasks;
	const mine = tasks.filter((x) => x.assigneeId === t.meId);
	const active = (projects?.projects ?? []).filter(
		(p) => p.status !== "complete",
	);
	const open = tasks.filter((x) => !isClosed(x.status));
	const doneWk = tasks.filter(
		(x) =>
			x.status === "completed" &&
			x.completedAt &&
			now.getTime() - Date.parse(x.completedAt) < WEEK_MS,
	);
	const over = tasks.filter((x) => isOverdue(x));
	const lists: Record<Tab, TaskItem[]> = {
		upcoming: sortTasks(
			mine.filter((x) => !isClosed(x.status) && !isOverdue(x)),
			{ f: "due", dir: 1 },
		),
		overdue: mine.filter((x) => isOverdue(x)),
		completed: sortTasks(
			mine.filter((x) => x.status === "completed"),
			{ f: "updated", dir: 1 },
		),
	};
	const cur = lists[tab].slice(0, 7);
	const due = (a: number, b: number) =>
		sortTasks(
			open.filter((x) => {
				if (!x.dueDate) return false;
				const n = differenceInCalendarDays(parseISO(x.dueDate), now);
				return n >= a && n <= b;
			}),
			{ f: "priority", dir: 1 },
		);
	const deadlines = [
		["Today", due(0, 0)],
		["Tomorrow", due(1, 1)],
		["This week", due(2, 7)],
	] as const;
	const statsOf = (id: string) =>
		projects?.projectStats.find((s) => s.projectId === id);
	const canCreateTask = (projects?.projects ?? []).some(
		(p) => p.status !== "complete" && hasRight(p.myAccess, "edit"),
	);
	const member = (id: string | null) => t.ws?.members.find((m) => m.id === id);

	const stat = (
		icon: React.ReactNode,
		label: string,
		value: number,
		note: string,
		onPress: () => void,
		tone?: string,
		noteTone?: string,
	) => (
		<Pressable
			accessibilityRole="link"
			onPress={onPress}
			className="flex-1 gap-1.5 p-4"
		>
			<View className="flex-row items-center gap-1.5">
				{icon}
				<Text className="font-normal text-sm" style={{ color: q.text2 }}>
					{label}
				</Text>
			</View>
			{loading ? (
				<>
					<Skeleton className="my-1 h-6 w-8 rounded-md" />
					<Skeleton className="my-0.5 h-4 w-24 rounded-md" />
				</>
			) : (
				<>
					<Text
						className="font-semibold text-2xl text-foreground"
						style={tone ? { color: tone } : undefined}
					>
						{value}
					</Text>
					<Text
						className="font-normal text-sm"
						style={{ color: noteTone ?? q.text3 }}
					>
						{note}
					</Text>
				</>
			)}
		</Pressable>
	);

	return (
		<Page
			title="Home"
			refreshing={t.refreshing || pj.refreshing}
			onRefresh={refresh}
		>
			<PageHead
				title={title}
				sub={`${date} · Here's what's happening across your workspace.`}
			>
				{canCreateTask && (
					<View className="flex-row">
						<Button size="sm" onPress={() => router.push("/new-task")}>
							<Icon name="hugeicons:plus-sign" size={14} color={onAccent} />
							<Button.Label>New task</Button.Label>
						</Button>
					</View>
				)}
			</PageHead>
			{loading && failed && (
				<Text className="font-normal text-sm text-danger">{failed}</Text>
			)}

			<View className="overflow-hidden rounded-2xl border border-border bg-surface">
				<View className="flex-row border-b border-border">
					{stat(
						<Icon
							name="solar:folder-with-files-linear"
							size={14}
							color={q.text2}
						/>,
						"Active projects",
						active.length,
						`${active.filter((p) => p.status === "risk").length} at risk`,
						() => router.navigate("/projects"),
					)}
					<View className="w-px bg-border" />
					{stat(
						<StatusIcon status="todo" />,
						"Open tasks",
						open.length,
						`${open.filter((x) => x.assigneeId === t.meId).length} assigned to you`,
						() => openOnWebsite(`/w/${slug}/tasks`),
					)}
				</View>
				<View className="flex-row">
					{stat(
						<Icon name="solar:check-circle-linear" size={14} color={q.text2} />,
						"Completed",
						doneWk.length,
						"this week",
						() => openOnWebsite(`/w/${slug}/tasks`),
						undefined,
						q.green,
					)}
					<View className="w-px bg-border" />
					{stat(
						<Icon name="solar:alarm-linear" size={14} color={q.text2} />,
						"Overdue",
						over.length,
						over.length ? "need attention" : "all on track",
						() => router.navigate("/my-tasks"),
						over.length ? q.red : undefined,
						over.length ? q.red : q.text3,
					)}
				</View>
			</View>

			<Panel title="My tasks">
				<View className="flex-row items-center gap-2 px-3 pb-3">
					<View className="flex-1">
						<Segments
							value={tab}
							onChange={setTab}
							items={[
								{
									key: "upcoming",
									label: "Upcoming",
									count: loading ? undefined : lists.upcoming.length,
								},
								{
									key: "overdue",
									label: "Overdue",
									count: loading ? undefined : lists.overdue.length,
								},
								{
									key: "completed",
									label: "Completed",
									count: loading ? undefined : lists.completed.length,
								},
							]}
						/>
					</View>
					<Pressable
						accessibilityRole="link"
						accessibilityLabel="Open My Tasks"
						onPress={() => router.navigate("/my-tasks")}
						className="size-8 items-center justify-center"
					>
						<Icon
							name="solar:arrow-right-up-linear"
							size={15}
							color={q.text2}
						/>
					</Pressable>
				</View>
				{loading ? (
					<SkeletonRows rows={4} />
				) : cur.length ? (
					cur.map((x) => {
						const done = x.status === "completed";
						return (
							<Pressable
								key={x.id}
								accessibilityRole="button"
								onPress={() => t.open(x)}
								className="min-h-[38px] flex-row items-center gap-3 border-t border-border px-4 py-2.5"
							>
								<Pressable
									accessibilityRole="checkbox"
									accessibilityState={{
										checked: done,
										disabled: !t.canEdit(x),
									}}
									accessibilityLabel={`Complete ${x.name}`}
									disabled={!t.canEdit(x)}
									onPress={() => t.toggle(x)}
									hitSlop={8}
									className="size-4 items-center justify-center rounded-full border"
									style={{
										borderColor: done ? q.done : q.borderStrong,
										backgroundColor: done ? q.done : undefined,
									}}
								>
									{done && <Icon name="tick" size={10} color="#fff" />}
								</Pressable>
								<StatusIcon status={x.status} />
								<Text
									numberOfLines={1}
									className={`min-w-0 flex-1 font-normal text-[14px] ${done ? "text-muted line-through" : "text-foreground"}`}
								>
									{x.name}
								</Text>
								<PrIcon p={x.priority} />
							</Pressable>
						);
					})
				) : (
					<Empty
						icon={
							tab === "overdue"
								? "solar:check-circle-linear"
								: "solar:checklist-minimalistic-linear"
						}
						title={tab === "overdue" ? "Nothing overdue" : "No tasks here"}
						hint={
							tab === "overdue"
								? "Every task assigned to you is on schedule."
								: "Add a task to get things moving."
						}
					/>
				)}
				{lists[tab].length > 7 && (
					<Pressable
						onPress={() => router.navigate("/my-tasks")}
						className="flex-row items-center gap-1.5 border-t border-border px-4 py-2.5"
					>
						<Text className="font-normal text-sm text-muted">
							View all {lists[tab].length} tasks
						</Text>
						<Icon name="arrowRight" size={13} color={muted} />
					</Pressable>
				)}
			</Panel>

			<Panel
				title="Project progress"
				action={
					<GhostLink
						label="All projects"
						onPress={() => router.navigate("/projects")}
					/>
				}
			>
				<ScrollView horizontal showsHorizontalScrollIndicator={false}>
					<View style={{ minWidth: 560 }}>
						<View className="flex-row border-t border-border px-4 py-2">
							{[
								["Project", 190],
								["Status", 120],
								["Progress", 130],
								["Due", 60],
								["Team", 60],
							].map(([h, w]) => (
								<Text
									key={h}
									className="font-normal text-sm"
									style={{ width: w as number, color: q.text3 }}
								>
									{h}
								</Text>
							))}
						</View>
						{loading && <SkeletonRows rows={3} />}
						{active.map((p) => {
							const s = statsOf(p.id);
							const pct = s?.total ? Math.round((s.done / s.total) * 100) : 0;
							const st = statusOf(p.status);
							const people = (s?.memberIds ?? []).flatMap((id) =>
								(projects?.members ?? []).filter((m) => m.id === id),
							);
							return (
								<Pressable
									key={p.id}
									onPress={() =>
										router.push({ pathname: "/p/[id]", params: { id: p.id } })
									}
									className="flex-row items-center border-t border-border px-4 py-2.5"
								>
									<View
										className="flex-row items-center gap-2.5"
										style={{ width: 190 }}
									>
										<View
											className="size-7 items-center justify-center rounded-lg"
											style={{ backgroundColor: `${projectColor(p.color)}22` }}
										>
											<Icon
												name={iconOf(p.icon ?? "icon-[solar--folder-linear]")}
												size={14}
												color={projectColor(p.color)}
											/>
										</View>
										<Text
											numberOfLines={1}
											className="flex-1 font-medium text-[14px] text-foreground"
										>
											{p.title}
										</Text>
									</View>
									<View style={{ width: 120 }}>
										<View className="flex-row items-center gap-1.5 self-start rounded-md border border-border px-2 py-0.5">
											<View
												className="size-1.5 rounded-full"
												style={{ backgroundColor: st.color }}
											/>
											<Text className="font-medium text-sm text-foreground">
												{st.name}
											</Text>
										</View>
									</View>
									<View
										className="flex-row items-center gap-2"
										style={{ width: 130 }}
									>
										<View
											className="h-1.5 flex-1 overflow-hidden rounded-full"
											style={{ backgroundColor: q.surface2 }}
										>
											<View
												className="h-full rounded-full"
												style={{
													width: `${pct}%`,
													// the website's bar is the accent unless at risk
													backgroundColor: p.status === "risk" ? q.red : accent,
												}}
											/>
										</View>
										<Text
											className="w-8 font-normal text-xs"
											style={{ color: q.text3 }}
										>
											{pct}%
										</Text>
									</View>
									<Text
										className="font-normal text-sm"
										style={{ width: 60, color: q.text2 }}
									>
										{p.dueDate
											? new Date(`${p.dueDate}T00:00:00`).toLocaleDateString(
													"en-US",
													{ month: "short", day: "numeric" },
												)
											: "—"}
									</Text>
									<View className="flex-row" style={{ width: 60 }}>
										{people.slice(0, 3).map((m, i) => (
											<View
												key={m.id}
												style={i ? { marginLeft: -5 } : undefined}
											>
												<Av name={m.name} image={m.image} />
											</View>
										))}
									</View>
								</Pressable>
							);
						})}
					</View>
				</ScrollView>
			</Panel>

			<Panel
				title="Upcoming deadlines"
				action={
					<GhostLink
						label="Calendar"
						icon="solar:calendar-linear"
						onPress={() => openOnWebsite(`/w/${slug}/calendar`)}
					/>
				}
			>
				<View className="px-4 pb-2">
					{deadlines.map(([label, list]) => (
						<View key={label} className="mb-2.5">
							<View className="mb-1 flex-row gap-1.5">
								<Text
									className="font-semibold text-xs"
									style={{ color: q.text2 }}
								>
									{label}
								</Text>
								{!loading && (
									<Text
										className="font-medium text-xs"
										style={{ color: q.text3 }}
									>
										{list.length}
									</Text>
								)}
							</View>
							{loading ? (
								<Skeleton className="my-1.5 h-4 w-3/4 rounded-md" />
							) : list.length ? (
								<>
									{list.slice(0, 4).map((x) => {
										const m = member(x.assigneeId);
										return (
											<Pressable
												key={x.id}
												onPress={() => t.open(x)}
												className="h-[30px] flex-row items-center gap-2"
											>
												<View
													className="size-2 rounded-sm"
													style={{
														backgroundColor: projectColor(
															t.project(x.projectId)?.color,
														),
													}}
												/>
												<Text
													numberOfLines={1}
													className="flex-1 font-normal text-sm text-foreground"
												>
													{x.name}
												</Text>
												<PrIcon p={x.priority} size={13} />
												{m && <Av name={m.name} image={m.image} />}
											</Pressable>
										);
									})}
									{list.length > 4 && (
										<Text
											className="pl-4 font-normal text-xs"
											style={{ color: q.text3 }}
										>
											+{list.length - 4} more
										</Text>
									)}
								</>
							) : (
								<Text
									className="py-1 font-normal text-sm"
									style={{ color: q.text3 }}
								>
									Nothing due
								</Text>
							)}
						</View>
					))}
				</View>
			</Panel>

			<Panel
				title="Recent activity"
				action={
					<GhostLink
						label="View all"
						onPress={() => openOnWebsite(`/w/${slug}/activity`)}
					/>
				}
			>
				<View className="px-4 pb-3">
					{!feed.data && !feed.error ? (
						<SkeletonRows rows={3} avatar />
					) : feed.data?.workspace?.activity.length ? (
						feed.data.workspace.activity.slice(0, 7).map((a, i, all) => (
							<View key={a.id} className="flex-row gap-3">
								<View className="items-center">
									<Av name={a.actor?.name ?? "?"} image={a.actor?.image} />
									{i < all.length - 1 && (
										<View
											className="w-px flex-1"
											style={{ backgroundColor: q.borderStrong }}
										/>
									)}
								</View>
								<Text className="flex-1 pb-3.5 font-normal text-sm leading-5 text-foreground">
									<Text className="font-semibold">
										{a.actor
											? a.actor.id === user?.id
												? "You"
												: a.actor.name
											: "Someone"}
									</Text>
									{a.via === "assistant" && (
										<Text style={{ color: q.text3 }}> via Zad</Text>
									)}{" "}
									<Text style={{ color: q.text2 }}>{a.verb}</Text>{" "}
									{a.target && <Text className="font-medium">{a.target}</Text>}{" "}
									{a.extra && <Text style={{ color: q.text2 }}>{a.extra}</Text>}
								</Text>
								<Text
									className="font-normal text-xs"
									style={{ color: q.text3 }}
								>
									{ago(a.createdAt)}
								</Text>
							</View>
						))
					) : (
						<Text className="font-normal text-sm" style={{ color: q.text3 }}>
							No activity yet
						</Text>
					)}
				</View>
			</Panel>
		</Page>
	);
}
