import { router } from "expo-router";
import { Button, useThemeColor } from "heroui-native";
import { useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import {
	PROJECTS,
	type ProjectSummary,
} from "@zadaci/shared/graphql/operations";
import { can } from "@zadaci/shared/lib/permissions";
import { PSTAT } from "@zadaci/shared/lib/projects";
import { fmtDay } from "@zadaci/shared/lib/time";
import { Icon, iconOf } from "@/icons";
import { useQuery } from "@/lib/query";
import { openOnWebsite } from "@/lib/website";
import { useWorkspace } from "@/lib/workspaces";
import {
	LoadingCards,
	projectColor,
	useProjectStatus,
} from "@/workspace/parts";
import { Page, PageHead } from "@/workspace/shell";
import { Av, noOutline, PickPill, useQ } from "@/workspace/task-bits";

// The website's Projects page (routes/_authed/w/$slug/projects.tsx), in its grid layout.

const SORTS = [
	["recent", "Recently active"],
	["name", "Name"],
	["due", "Due date"],
	["progress", "Progress"],
] as const;
type Sort = (typeof SORTS)[number][0];

export default function Projects() {
	const slug = useWorkspace();
	const q = useQ();
	const accent = useThemeColor("accent");
	const onAccent = useThemeColor("accent-foreground");
	const statusOf = useProjectStatus();
	const pj = useQuery(PROJECTS, slug ? { slug } : null);
	const [query, setQuery] = useState("");
	const [status, setStatus] = useState("all");
	const [sort, setSort] = useState<Sort>("recent");
	const ws = pj.data?.workspace;
	if (!ws)
		return (
			<Page title="Projects">
				<PageHead title="Projects" />
				{pj.error ? (
					<Text className="font-normal text-sm text-danger">{pj.error}</Text>
				) : (
					<LoadingCards />
				)}
			</Page>
		);

	const statsOf = (id: string) =>
		ws.projectStats.find((s) => s.projectId === id);
	const progressOf = (id: string) => {
		const s = statsOf(id);
		return s?.total ? Math.round((s.done / s.total) * 100) : 0;
	};
	const sorter: Record<Sort, (p: ProjectSummary) => string | number> = {
		recent: (p) => -new Date(statsOf(p.id)?.lastActivityAt ?? 0).getTime(),
		name: (p) => p.title.toLowerCase(),
		due: (p) => p.dueDate ?? "9999",
		progress: (p) => -progressOf(p.id),
	};
	const by = sorter[sort];
	const qq = query.trim().toLowerCase();
	const projects = ws.projects
		.filter(
			(p) =>
				(status === "all" || p.status === status) &&
				(!qq ||
					p.title.toLowerCase().includes(qq) ||
					(p.description ?? "").toLowerCase().includes(qq)),
		)
		.sort((a, b) => (by(a) > by(b) ? 1 : by(a) < by(b) ? -1 : 0));
	const active = ws.projects.filter((p) => p.status !== "complete").length;
	const canCreate = can(ws.role, "createProjects", ws.settings);
	const select = (label: string, value: string) => (
		<>
			<Text className="font-normal text-sm text-foreground">{value}</Text>
			<Icon name="solar:alt-arrow-down-linear" size={13} color={q.text2} />
		</>
	);

	return (
		<Page title="Projects" refreshing={pj.refreshing} onRefresh={pj.refresh}>
			<PageHead
				title="Projects"
				sub={`${active} active · ${ws.projects.length - active} completed`}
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
			<View className="flex-row flex-wrap gap-2">
				<View className="h-9 min-w-[180px] flex-1 flex-row items-center gap-2 rounded-lg border border-border bg-surface px-2.5">
					<Icon name="solar:magnifer-linear" size={13} color={q.text3} />
					<TextInput
						accessibilityLabel="Search projects"
						placeholder="Search projects"
						placeholderTextColor={q.text3}
						value={query}
						onChangeText={setQuery}
						style={noOutline}
						className="flex-1 font-normal text-sm text-foreground"
					/>
				</View>
				<PickPill
					label="Filter by status"
					className="h-9 flex-row items-center gap-2 rounded-lg border border-border bg-surface px-3"
					pill={select(
						"Filter by status",
						status === "all"
							? "All statuses"
							: PSTAT[status as keyof typeof PSTAT].name,
					)}
					items={[
						["all", "All statuses"] as const,
						...Object.entries(PSTAT).map(([k, v]) => [k, v.name] as const),
					].map(([k, n]) => ({
						id: k,
						name: n,
						on: status === k,
					}))}
					onPick={setStatus}
				/>
				<PickPill
					label="Sort"
					className="h-9 flex-row items-center gap-2 rounded-lg border border-border bg-surface px-3"
					pill={select("Sort", `Sort: ${SORTS.find(([k]) => k === sort)?.[1]}`)}
					items={SORTS.map(([k, n]) => ({
						id: k,
						name: `Sort: ${n}`,
						on: sort === k,
					}))}
					onPick={(id) => setSort(id as Sort)}
				/>
			</View>
			{projects.map((p) => {
				const s = statsOf(p.id);
				const pct = progressOf(p.id);
				const st = statusOf(p.status);
				const people = (s?.memberIds ?? []).flatMap((id) =>
					ws.members.filter((m) => m.id === id),
				);
				return (
					<Pressable
						key={p.id}
						accessibilityRole="link"
						// shortcut: the project page opens on the website until the app has it
						onPress={() => openOnWebsite(`/w/${slug}/p/${p.id}`)}
						className="gap-4 rounded-2xl border border-border bg-surface p-4"
					>
						<View className="flex-row items-center gap-2.5">
							<View
								className="size-7 items-center justify-center rounded-lg"
								style={{ backgroundColor: `${projectColor(p.color)}22` }}
							>
								<Icon
									name={iconOf(p.icon ?? "icon-[solar--folder-linear]")}
									size={15}
									color={projectColor(p.color)}
								/>
							</View>
							<View className="min-w-0 flex-1 flex-row items-center gap-1.5">
								<Text
									numberOfLines={1}
									className="font-semibold text-[15px] text-foreground"
								>
									{p.title}
								</Text>
								{p.isFavorite && (
									<Icon name="solar:star-bold" size={12} color={q.amber} />
								)}
								{p.access === "private" && (
									<Icon
										name="solar:lock-keyhole-linear"
										size={12}
										color={q.text3}
									/>
								)}
							</View>
							<View className="flex-row items-center gap-1.5 rounded-md border border-border px-2 py-0.5">
								<View
									className="size-1.5 rounded-full"
									style={{ backgroundColor: st.color }}
								/>
								<Text className="font-medium text-sm text-foreground">
									{st.name}
								</Text>
							</View>
						</View>
						<Text
							numberOfLines={2}
							className="font-normal text-sm leading-5"
							style={{ color: q.text2 }}
						>
							{p.description || "No description yet."}
						</Text>
						<View className="flex-row items-center gap-2.5">
							<View
								className="h-1.5 flex-1 overflow-hidden rounded-full"
								style={{ backgroundColor: q.surface2 }}
							>
								<View
									className="h-full rounded-full"
									style={{
										width: `${pct}%`,
										backgroundColor:
											p.status === "complete"
												? q.green
												: p.status === "risk"
													? q.red
													: accent,
									}}
								/>
							</View>
							<Text className="font-medium text-xs text-foreground">
								{pct}%
							</Text>
						</View>
						<View className="flex-row items-center gap-3 border-t border-border pt-3">
							<View className="flex-row items-center gap-1">
								<Icon
									name="solar:check-circle-linear"
									size={12}
									color={q.text2}
								/>
								<Text
									className="font-normal text-sm"
									style={{ color: q.text2 }}
								>
									{s?.done ?? 0}/{s?.total ?? 0}
								</Text>
							</View>
							<View className="flex-row items-center gap-1">
								<Icon name="solar:calendar-linear" size={12} color={q.text2} />
								<Text
									className="font-normal text-sm"
									style={{ color: q.text2 }}
								>
									{fmtDay(p.dueDate)}
								</Text>
							</View>
							<View className="flex-1" />
							<View className="flex-row">
								{people.slice(0, 3).map((m, i) => (
									<View key={m.id} style={i ? { marginLeft: -5 } : undefined}>
										<Av name={m.name} image={m.image} />
									</View>
								))}
							</View>
						</View>
					</Pressable>
				);
			})}
		</Page>
	);
}
