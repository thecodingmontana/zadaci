import { router } from "expo-router";
import { useState } from "react";
import { Text, View } from "react-native";
import { PROJECTS } from "@zadaci/shared/graphql/operations";
import { isClosed } from "@zadaci/shared/lib/tasks";
import { isOverdue, sortTasks } from "@zadaci/shared/lib/view-engine";
import { authClient } from "@/lib/auth";
import { useQuery } from "@/lib/query";
import { useWorkspace } from "@/lib/workspaces";
import {
	Empty,
	LoadingCards,
	Panel,
	projectColor,
	Segments,
	Stat,
	TabScreen,
	TaskRow,
	useProjectStatus,
	useTones,
} from "@/workspace/parts";
import { useTasks } from "@/workspace/tasks";

const WEEK_MS = 7 * 86_400_000;
type Tab = "upcoming" | "overdue" | "completed";

/** The workspace's home, as the website's: greeting, the four numbers, my tasks, project progress. */
export default function Home() {
	const slug = useWorkspace();
	const user = authClient.useSession().data?.user;
	const t = useTasks(slug);
	const pj = useQuery(PROJECTS, slug ? { slug } : null);
	const tones = useTones();
	const statusOf = useProjectStatus();
	const [tab, setTab] = useState<Tab>("upcoming");

	const now = new Date();
	const h = now.getHours();
	const greet =
		h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
	const title = `${greet}, ${user?.name.split(" ")[0] ?? ""}`;
	const subtitle = now.toLocaleDateString(undefined, {
		weekday: "long",
		month: "long",
		day: "numeric",
	});
	const refresh = () => Promise.all([t.refresh(), pj.refresh()]);
	const projects = pj.data?.workspace;
	if (!t.ws || !projects)
		return (
			<TabScreen title={title} subtitle={subtitle}>
				{t.error || pj.error ? (
					<Text className="font-normal text-sm text-danger">
						{t.error ?? pj.error}
					</Text>
				) : (
					<LoadingCards />
				)}
			</TabScreen>
		);

	const mine = t.tasks.filter((x) => x.assigneeId === t.meId);
	const active = projects.projects.filter((p) => p.status !== "complete");
	const open = t.tasks.filter((x) => !isClosed(x.status));
	const doneWk = t.tasks.filter(
		(x) =>
			x.status === "completed" &&
			x.completedAt &&
			now.getTime() - Date.parse(x.completedAt) < WEEK_MS,
	);
	const over = t.tasks.filter((x) => isOverdue(x));
	const lists: Record<Tab, typeof mine> = {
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
	const stats = (id: string) =>
		projects.projectStats.find((s) => s.projectId === id);

	return (
		<TabScreen
			title={title}
			subtitle={`${subtitle} · Here's what's happening across your workspace.`}
			refreshing={t.refreshing || pj.refreshing}
			onRefresh={refresh}
		>
			<View className="gap-3">
				<View className="flex-row gap-3">
					<Stat
						icon="solar:folder-with-files-linear"
						label="Active projects"
						value={active.length}
						note={`${active.filter((p) => p.status === "risk").length} at risk`}
						onPress={() => router.navigate("/more")}
					/>
					<Stat
						icon="solar:checklist-minimalistic-linear"
						label="Open tasks"
						value={open.length}
						note={`${open.filter((x) => x.assigneeId === t.meId).length} assigned to you`}
						onPress={() => router.navigate("/my-tasks")}
					/>
				</View>
				<View className="flex-row gap-3">
					<Stat
						icon="solar:check-circle-linear"
						label="Completed"
						value={doneWk.length}
						note="this week"
						tone={tones.green}
					/>
					<Stat
						icon="solar:alarm-linear"
						label="Overdue"
						value={over.length}
						note={over.length ? "need attention" : "all on track"}
						tone={over.length ? tones.red : undefined}
						onPress={() => router.navigate("/my-tasks")}
					/>
				</View>
			</View>

			<Panel
				title="My tasks"
				action={{
					label: "All",
					onPress: () => router.navigate("/my-tasks"),
				}}
			>
				<View className="px-3 pb-3">
					<Segments
						value={tab}
						onChange={setTab}
						items={[
							{
								key: "upcoming",
								label: "Upcoming",
								count: lists.upcoming.length,
							},
							{ key: "overdue", label: "Overdue", count: lists.overdue.length },
							{
								key: "completed",
								label: "Done",
								count: lists.completed.length,
							},
						]}
					/>
				</View>
				{lists[tab].length ? (
					lists[tab]
						.slice(0, 7)
						.map((x) => (
							<TaskRow
								key={x.id}
								task={x}
								project={t.project(x.projectId)}
								onToggle={t.canEdit(x) ? () => t.toggle(x) : undefined}
								onPress={() => t.open(x)}
							/>
						))
				) : tab === "overdue" ? (
					<Empty
						icon="solar:check-circle-linear"
						title="Nothing overdue"
						hint="Every task assigned to you is on schedule."
					/>
				) : (
					<Empty
						icon="solar:checklist-minimalistic-linear"
						title="No tasks here"
						hint="Add a task with the + button to get things moving."
					/>
				)}
			</Panel>

			<Panel title="Project progress">
				{active.length ? (
					active.map((p) => {
						const s = stats(p.id);
						const pct = s?.total ? Math.round((s.done / s.total) * 100) : 0;
						const st = statusOf(p.status);
						return (
							<View
								key={p.id}
								className="gap-2 border-t border-border px-4 py-3"
							>
								<View className="flex-row items-center gap-2">
									<View
										className="size-2.5 rounded-full"
										style={{ backgroundColor: projectColor(p.color) }}
									/>
									<Text
										numberOfLines={1}
										className="min-w-0 flex-1 font-medium text-sm text-foreground"
									>
										{p.title}
									</Text>
									<Text
										className="font-medium text-xs"
										style={{ color: st.color }}
									>
										{st.name}
									</Text>
								</View>
								<View className="flex-row items-center gap-2">
									<View className="h-1.5 flex-1 overflow-hidden rounded-full bg-default">
										<View
											className="h-full rounded-full"
											style={{
												width: `${pct}%`,
												backgroundColor:
													p.status === "risk"
														? tones.red
														: projectColor(p.color),
											}}
										/>
									</View>
									<Text className="w-9 text-right font-normal text-xs text-muted">
										{pct}%
									</Text>
								</View>
							</View>
						);
					})
				) : (
					<Empty
						icon="solar:folder-with-files-linear"
						title="No active projects"
						hint="Start one with the + button."
					/>
				)}
			</Panel>
		</TabScreen>
	);
}
