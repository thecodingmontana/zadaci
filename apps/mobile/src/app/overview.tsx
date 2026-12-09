import { router } from "expo-router";
import { Button, Skeleton, useThemeColor } from "heroui-native";
import type { ReactNode } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { OVERVIEW } from "@zadaci/shared/graphql/operations";
import { can } from "@zadaci/shared/lib/permissions";
import { TASK_STATUSES } from "@zadaci/shared/lib/tasks";
import { daysUntil, fmtDay, relDay } from "@zadaci/shared/lib/time";
import { isOverdue } from "@zadaci/shared/lib/view-engine";
import { DEFAULT_CAPACITY, weeklyLoad } from "@zadaci/shared/lib/workload";
import { Icon, iconOf } from "@/icons";
import { useQuery } from "@/lib/query";
import { useWorkspace } from "@/lib/workspaces";
import { QuestCard } from "@/workspace/quest-card";
import {
	projectColor,
	SkeletonRows,
	useProjectStatus,
} from "@/workspace/parts";
import { Page, PageHead } from "@/workspace/shell";
import { Av, StatusIcon, useQ } from "@/workspace/task-bits";
import { useProjectsData, useTasksData } from "@/workspace/data";

// The workspace overview, as the website's (routes/_authed/w/$slug/overview.tsx): the four
// numbers, the portfolio table (scrolled sideways, as on a phone there), tasks by status, workload
// and upcoming milestones, one column.

function Panel({
	title,
	note,
	children,
}: {
	title: string;
	note?: string;
	children: ReactNode;
}) {
	const q = useQ();
	return (
		<View className="overflow-hidden rounded-2xl border border-border bg-surface">
			<View className="min-h-12 flex-row items-center justify-between gap-2 px-4 pt-3 pb-2">
				<Text className="font-semibold text-[14px] text-foreground">
					{title}
				</Text>
				{note && (
					<Text className="font-normal text-xs" style={{ color: q.text3 }}>
						{note}
					</Text>
				)}
			</View>
			{children}
		</View>
	);
}

const COLS = [
	["Project", 200],
	["Lead", 110],
	["Status", 110],
	["Progress", 130],
	["Open", 56],
	["Overdue", 70],
	["Due", 100],
] as const;

export default function Overview() {
	const slug = useWorkspace();
	const vars = slug ? { slug } : null;
	const ov = useQuery(OVERVIEW, vars);
	const pj = useProjectsData(slug);
	const tk = useTasksData(slug);
	const q = useQ();
	const statusOf = useProjectStatus();
	const onAccent = useThemeColor("accent-foreground");
	const o = ov.data?.workspace;
	const p = pj.data?.workspace;
	const t = tk.data?.workspace;
	const loading = !o || !p || !t;
	const failed = ov.error ?? pj.error ?? tk.error;

	const all = t?.tasks ?? [];
	const projects = p?.projects ?? [];
	const members = p?.members ?? [];
	const done = all.filter((x) => x.status === "completed").length;
	const pct = (n: number) => Math.round((n / Math.max(all.length, 1)) * 100);
	const counts = TASK_STATUSES.map((s) => ({
		s,
		n: all.filter((x) => x.status === s.id).length,
	}));
	const statsOf = (id: string) =>
		p?.projectStats.find((s) => s.projectId === id);
	const load = members
		.map((m) => ({
			m,
			ts: all.filter((x) => x.assigneeId === m.id && x.status !== "completed"),
		}))
		.sort((a, b) => b.ts.length - a.ts.length);
	const maxL = Math.max(...load.map((l) => l.ts.length), 1);
	const capacity = p?.settings.capacity ?? DEFAULT_CAPACITY;
	const weeks = weeklyLoad(
		all,
		load.map((l) => l.m.id),
	);
	const starts =
		weeks
			.values()
			.next()
			.value?.weeks.map((w) => w.start) ?? [];
	const milestones = (o?.projects ?? [])
		.flatMap((pr) => pr.milestones.map((m) => ({ ...m, p: pr })))
		.filter((m) => daysUntil(m.date) >= 0)
		.sort((a, b) => a.date.localeCompare(b.date))
		.slice(0, 6);
	const canCreate = !!p && can(p.role, "createProjects", p.settings);
	const openProject = (id: string, tab?: string) =>
		router.push({ pathname: "/p/[id]", params: { id, ...(tab && { tab }) } });

	const stat = (label: string, value: number | string, note: string) => (
		<View className="flex-1 gap-1 p-4">
			<Text className="font-normal text-sm" style={{ color: q.text2 }}>
				{label}
			</Text>
			{loading ? (
				<>
					<Skeleton className="my-1 h-6 w-10 rounded-md" />
					<Skeleton className="my-0.5 h-4 w-20 rounded-md" />
				</>
			) : (
				<>
					<Text className="font-semibold text-2xl text-foreground">
						{value}
					</Text>
					<Text className="font-normal text-sm" style={{ color: q.text3 }}>
						{note}
					</Text>
				</>
			)}
		</View>
	);
	const cell = (i: number, child: ReactNode, right?: boolean) => (
		<View
			style={{ width: COLS[i][1] }}
			className={`px-2 ${right ? "items-end" : ""}`}
		>
			{child}
		</View>
	);

	return (
		<Page
			title="Overview"
			back
			refreshing={ov.refreshing || pj.refreshing || tk.refreshing}
			onRefresh={() =>
				void Promise.all([ov.refresh(), pj.refresh(), tk.refresh()])
			}
		>
			<PageHead
				title="Workspace overview"
				sub={`Health of every project in ${o?.name ?? "this workspace"}.`}
			>
				{canCreate && (
					<View className="flex-row">
						<Button size="sm" onPress={() => router.push("/new-project")}>
							<Icon name="hugeicons:plus-sign" size={14} color={onAccent} />
							<Button.Label>New project</Button.Label>
						</Button>
					</View>
				)}
			</PageHead>
			<QuestCard slug={slug} />
			{loading && failed && (
				<Text className="font-normal text-sm text-danger">{failed}</Text>
			)}

			<View className="overflow-hidden rounded-2xl border border-border bg-surface">
				<View className="flex-row border-b border-border">
					{stat(
						"Projects",
						projects.length,
						`${projects.filter((x) => x.status === "complete").length} completed`,
					)}
					<View className="w-px bg-border" />
					{stat("Tasks", all.length, `${all.length - done} open`)}
				</View>
				<View className="flex-row">
					{stat("Completion rate", `${pct(done)}%`, "across all projects")}
					<View className="w-px bg-border" />
					{stat(
						"Members",
						members.length,
						`${o?.invites.length ?? 0} pending invite`,
					)}
				</View>
			</View>

			<Panel title="Portfolio">
				{loading ? (
					<SkeletonRows rows={3} />
				) : (
					<ScrollView horizontal showsHorizontalScrollIndicator={false}>
						<View className="pb-2">
							<View className="flex-row border-b border-border px-2 py-2">
								{COLS.map(([name], i) =>
									cell(
										i,
										<Text
											className="font-medium text-xs"
											style={{ color: q.text3 }}
										>
											{name}
										</Text>,
										i === 4 || i === 5,
									),
								)}
							</View>
							{projects.map((pr) => {
								const s = statsOf(pr.id);
								const prog = s?.total
									? Math.round((s.done / s.total) * 100)
									: 0;
								// counted here so "today" is this phone's day, like the task lists
								const overdue = all.filter(
									(x) => x.projectId === pr.id && isOverdue(x),
								).length;
								const lead = members.find((m) => m.id === pr.leadId);
								const st = statusOf(pr.status);
								return (
									<Pressable
										key={pr.id}
										accessibilityRole="link"
										accessibilityLabel={pr.title}
										onPress={() => openProject(pr.id, "overview")}
										className="h-11 flex-row items-center border-b border-border px-2"
									>
										{cell(
											0,
											<View className="flex-row items-center gap-2">
												<Icon
													name={iconOf(
														pr.icon ?? "icon-[solar--folder-linear]",
													)}
													size={14}
													color={projectColor(pr.color)}
												/>
												<Text
													numberOfLines={1}
													className="flex-1 font-medium text-sm text-foreground"
												>
													{pr.title}
												</Text>
											</View>,
										)}
										{cell(
											1,
											lead ? (
												<View className="flex-row items-center gap-1.5">
													<Av name={lead.name} image={lead.image} size={18} />
													<Text
														numberOfLines={1}
														className="flex-1 font-normal text-sm"
														style={{ color: q.text2 }}
													>
														{lead.name.split(" ")[0]}
													</Text>
												</View>
											) : (
												<Text style={{ color: q.text3 }}>—</Text>
											),
										)}
										{cell(
											2,
											<View className="flex-row items-center gap-1.5 self-start rounded-md border border-border px-2 py-0.5">
												<View
													className="size-1.5 rounded-full"
													style={{ backgroundColor: st.color }}
												/>
												<Text className="font-medium text-xs text-foreground">
													{st.name}
												</Text>
											</View>,
										)}
										{cell(
											3,
											<View className="flex-row items-center gap-2">
												<View
													className="h-1.5 flex-1 overflow-hidden rounded-full"
													style={{ backgroundColor: q.surface2 }}
												>
													<View
														className="h-full rounded-full"
														style={{
															width: `${prog}%`,
															backgroundColor:
																pr.status === "complete"
																	? q.green
																	: pr.status === "risk"
																		? q.red
																		: projectColor(pr.color),
														}}
													/>
												</View>
												<Text
													className="w-8 font-normal text-xs"
													style={{ color: q.text3 }}
												>
													{prog}%
												</Text>
											</View>,
										)}
										{cell(
											4,
											<Text className="font-normal text-sm text-foreground">
												{(s?.total ?? 0) - (s?.done ?? 0)}
											</Text>,
											true,
										)}
										{cell(
											5,
											<Text
												className="font-normal text-sm"
												style={{ color: overdue ? q.red : q.text3 }}
											>
												{overdue}
											</Text>,
											true,
										)}
										{cell(
											6,
											<Text
												className="font-normal text-sm"
												style={{ color: q.text2 }}
											>
												{fmtDay(pr.dueDate)}
											</Text>,
										)}
									</Pressable>
								);
							})}
						</View>
					</ScrollView>
				)}
			</Panel>

			<Panel title="Tasks by status">
				<View className="gap-1 px-4 pb-3">
					<View
						className="mb-2 h-2.5 flex-row gap-0.5 overflow-hidden rounded-full"
						style={{ backgroundColor: q.surface2 }}
					>
						{counts
							.filter(({ n }) => n > 0)
							.map(({ s, n }) => (
								<View
									key={s.id}
									style={{ width: `${pct(n)}%`, backgroundColor: q[s.st] }}
								/>
							))}
					</View>
					{counts.map(({ s, n }) => (
						<View key={s.id} className="h-7 flex-row items-center gap-2">
							<StatusIcon status={s.id} />
							<Text className="flex-1 font-normal text-sm text-foreground">
								{s.name}
							</Text>
							{loading ? (
								<Skeleton className="h-3.5 w-8 rounded-md" />
							) : (
								<>
									<Text
										className="font-normal text-sm"
										style={{ color: q.text2 }}
									>
										{n}
									</Text>
									<Text
										className="w-9 text-right font-normal text-sm"
										style={{ color: q.text3 }}
									>
										{pct(n)}%
									</Text>
								</>
							)}
						</View>
					))}
				</View>
			</Panel>

			<Panel
				title="Workload"
				note={`Open tasks per person · ${capacity}h a week each`}
			>
				{loading ? (
					<SkeletonRows rows={3} />
				) : (
					<View className="px-4 pb-3">
						{load.map(({ m, ts }) => (
							<View key={m.id} className="h-8 flex-row items-center gap-2">
								<Av name={m.name} image={m.image} size={20} />
								<Text
									numberOfLines={1}
									className="w-20 font-normal text-sm text-foreground"
								>
									{m.name.split(" ")[0]}
								</Text>
								<View
									className="h-2 flex-1 overflow-hidden rounded-full"
									style={{ backgroundColor: q.surface2 }}
								>
									<View
										className="h-full flex-row"
										style={{ width: `${(ts.length / maxL) * 100}%` }}
									>
										{TASK_STATUSES.filter((s) => s.id !== "completed").map(
											(s) => {
												const n = ts.filter((x) => x.status === s.id).length;
												return n ? (
													<View
														key={s.id}
														style={{ flex: n, backgroundColor: q[s.st] }}
													/>
												) : null;
											},
										)}
									</View>
								</View>
								<Text
									className="w-6 text-right font-normal text-sm"
									style={{ color: q.text2 }}
								>
									{ts.length}
								</Text>
							</View>
						))}
						{/* estimated hours due each week against the workspace's weekly capacity */}
						<View className="mt-3 flex-row py-1.5">
							<Text
								className="w-20 font-medium text-xs"
								style={{ color: q.text3 }}
							>
								Hours due
							</Text>
							{starts.map((d, i) => (
								<Text
									key={d.toISOString()}
									className="flex-1 text-right font-medium text-xs"
									style={{ color: q.text3 }}
								>
									{i ? fmtDay(d.toISOString()) : "This week"}
								</Text>
							))}
						</View>
						{load.map(({ m }) => (
							<View key={m.id} className="h-7 flex-row items-center">
								<Text
									numberOfLines={1}
									className="w-20 font-normal text-sm text-foreground"
								>
									{m.name.split(" ")[0]}
								</Text>
								{weeks.get(m.id)?.weeks.map((w) => {
									const over = w.hours > capacity;
									return (
										<Text
											key={w.start.toISOString()}
											className={`flex-1 text-right text-sm ${over ? "font-semibold" : "font-normal"}`}
											style={{
												color: over ? q.red : w.tasks ? q.text2 : q.text3,
											}}
										>
											{w.tasks ? `${Math.round(w.hours * 10) / 10}h` : "–"}
										</Text>
									);
								})}
							</View>
						))}
					</View>
				)}
			</Panel>

			<Panel title="Upcoming milestones">
				{loading ? (
					<SkeletonRows rows={2} />
				) : (
					<View className="px-4 pb-3">
						{milestones.length ? (
							milestones.map((m) => (
								<Pressable
									key={m.id}
									accessibilityRole="link"
									onPress={() => openProject(m.p.id, "timeline")}
									className="h-9 flex-row items-center gap-2.5"
								>
									<View
										className="mx-0.5 size-2 rounded-[1px]"
										style={{
											backgroundColor: projectColor(m.p.color),
											transform: [{ rotate: "45deg" }],
										}}
									/>
									<Text
										numberOfLines={1}
										className="flex-1 font-normal text-sm text-foreground"
									>
										{m.name}
										<Text style={{ color: q.text3 }}> · {m.p.title}</Text>
									</Text>
									<Text
										className="font-normal text-sm"
										style={{ color: q.text2 }}
									>
										{relDay(m.date)}
									</Text>
								</Pressable>
							))
						) : (
							<Text className="font-normal text-sm" style={{ color: q.text3 }}>
								No upcoming milestones
							</Text>
						)}
					</View>
				)}
			</Panel>
		</Page>
	);
}
