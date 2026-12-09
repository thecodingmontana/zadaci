import { router } from "expo-router";
import { Button, useThemeColor } from "heroui-native";
import { useState } from "react";
import { Text, TextInput, View } from "react-native";
import { type ProjectSummary, SHELL } from "@zadaci/shared/graphql/operations";
import { can } from "@zadaci/shared/lib/permissions";
import { PSTAT } from "@zadaci/shared/lib/projects";
import { Icon } from "@/icons";
import { useQuery } from "@/lib/query";
import { useWorkspace } from "@/lib/workspaces";
import { SkeletonCards } from "@/workspace/parts";
import { Page, PageHead } from "@/workspace/shell";
import { oneLine, PickPill, useQ } from "@/workspace/task-bits";
import { useProjectsData } from "@/workspace/data";
import { ProjectCard } from "@/workspace/project-card";

// The website's Projects page (routes/_authed/w/$slug/projects.tsx), in its grid layout.

const SORTS = [
	["recent", "Recently active"],
	["name", "Name"],
	["due", "Due date"],
	["progress", "Progress"],
	// the website sidebar's order (a project's ⋯ → Move up or down)
	["manual", "List order"],
] as const;
type Sort = (typeof SORTS)[number][0];

export default function Projects() {
	const slug = useWorkspace();
	const q = useQ();
	const onAccent = useThemeColor("accent-foreground");
	const pj = useProjectsData(slug);
	const [query, setQuery] = useState("");
	const [status, setStatus] = useState("all");
	const [sort, setSort] = useState<Sort>("recent");
	const ws = pj.data?.workspace;
	const order = (
		useQuery(SHELL, slug ? { slug } : null).data?.workspace?.projects ?? []
	).map((p) => p.id);
	const statsOf = (id: string) =>
		ws?.projectStats.find((s) => s.projectId === id);
	const progressOf = (id: string) => {
		const s = statsOf(id);
		return s?.total ? Math.round((s.done / s.total) * 100) : 0;
	};
	const sorter: Record<Sort, (p: ProjectSummary) => string | number> = {
		recent: (p) => -new Date(statsOf(p.id)?.lastActivityAt ?? 0).getTime(),
		name: (p) => p.title.toLowerCase(),
		due: (p) => p.dueDate ?? "9999",
		progress: (p) => -progressOf(p.id),
		manual: (p) => {
			const i = order.indexOf(p.id);
			return i < 0 ? order.length : i;
		},
	};
	const by = sorter[sort];
	const qq = query.trim().toLowerCase();
	const all = ws?.projects ?? [];
	const projects = all
		.filter(
			(p) =>
				(status === "all" || p.status === status) &&
				(!qq ||
					p.title.toLowerCase().includes(qq) ||
					(p.description ?? "").toLowerCase().includes(qq)),
		)
		.sort((a, b) => (by(a) > by(b) ? 1 : by(a) < by(b) ? -1 : 0));
	const active = all.filter((p) => p.status !== "complete").length;
	const canCreate = !!ws && can(ws.role, "createProjects", ws.settings);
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
				sub={
					ws ? `${active} active · ${all.length - active} completed` : undefined
				}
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
						style={oneLine}
						className="h-full flex-1 font-normal text-sm text-foreground"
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
			{!ws &&
				(pj.error ? (
					<Text className="font-normal text-sm text-danger">{pj.error}</Text>
				) : (
					<SkeletonCards />
				))}
			{projects.map((p) => {
				const s = statsOf(p.id);
				return (
					<ProjectCard
						key={p.id}
						p={p}
						s={s}
						people={(s?.memberIds ?? []).flatMap((id) =>
							(ws?.members ?? []).filter((m) => m.id === id),
						)}
					/>
				);
			})}
		</Page>
	);
}
