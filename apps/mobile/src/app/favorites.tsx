import { router } from "expo-router";
import { Button } from "heroui-native";
import { type ReactNode, useState } from "react";
import { Text, View } from "react-native";
import {
	BOOKMARK_COLLECTIONS,
	BOOKMARKS,
	type BookmarkItem,
} from "@zadaci/shared/graphql/bookmark-operations";
import { BookmarkSheet } from "@/bookmarks/bookmark-sheet";
import { BookmarkGrid } from "@/bookmarks/card";
import { useQuery } from "@/lib/query";
import { useWorkspace } from "@/lib/workspaces";
import { useProjectsData } from "@/workspace/data";
import { Empty, SkeletonCards, SkeletonRows } from "@/workspace/parts";
import { ProjectCard } from "@/workspace/project-card";
import { Page, PageHead } from "@/workspace/shell";
import { TaskLine } from "@/workspace/task-line";
import { useTasks } from "@/workspace/tasks";
import { useQ } from "@/workspace/task-bits";

// The website's Favorites page (routes/_authed/w/$slug/favorites.tsx): starred projects, then
// starred tasks, then starred bookmarks.

export default function Favorites() {
	const slug = useWorkspace();
	const vars = slug ? { slug } : null;
	const pj = useProjectsData(slug);
	const t = useTasks(slug);
	const marks = useQuery(BOOKMARKS, vars);
	const cols = useQuery(BOOKMARK_COLLECTIONS, vars);
	const [editing, setEditing] = useState<BookmarkItem>();

	const ws = pj.data?.workspace;
	const ps = ws?.projects.filter((p) => p.isFavorite);
	const ts = t.ws ? t.tasks.filter((x) => x.isFavorite) : undefined;
	const bs = marks.data?.bookmarks.filter((b) => b.isFavorite);
	const collections = cols.data?.bookmarkCollections ?? [];
	const none = ps?.length === 0 && ts?.length === 0 && bs?.length === 0;

	return (
		<Page
			title="Favorites"
			back
			refreshing={pj.refreshing || t.refreshing || marks.refreshing}
			onRefresh={() => {
				void pj.refresh();
				void t.refresh();
				void marks.refresh();
			}}
		>
			<PageHead
				title="Favorites"
				sub="Projects, tasks and bookmarks you've starred for quick access."
			/>
			{none ? (
				<View className="items-center overflow-hidden rounded-2xl border border-border bg-surface pb-6">
					<View className="-mt-px self-stretch">
						<Empty
							icon="solar:star-linear"
							title="No favorites yet"
							hint="Star a project, task or bookmark to pin it here."
						/>
					</View>
					<Button
						size="sm"
						variant="secondary"
						onPress={() => router.navigate("/projects")}
					>
						<Button.Label>Browse projects</Button.Label>
					</Button>
				</View>
			) : (
				<>
					<Section title="Projects" count={ps?.length}>
						{!ps ? (
							<SkeletonCards count={2} />
						) : ps.length ? (
							<View className="gap-3">
								{ps.map((p) => {
									const s = ws?.projectStats.find((x) => x.projectId === p.id);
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
							</View>
						) : (
							<Faint>No favorite projects.</Faint>
						)}
					</Section>
					<Section title="Tasks" count={ts?.length}>
						{!ts ? (
							<View className="overflow-hidden rounded-2xl border border-border bg-surface">
								<SkeletonRows rows={3} />
							</View>
						) : ts.length ? (
							<View className="overflow-hidden rounded-2xl border border-border bg-surface">
								{ts.map((x, i) => (
									<View key={x.id} style={i ? undefined : { marginTop: -1 }}>
										<TaskLine x={x} t={t} />
									</View>
								))}
							</View>
						) : (
							<Faint>Open a task and tap the star to add it here.</Faint>
						)}
					</Section>
					{!!bs?.length && slug && (
						<Section title="Bookmarks" count={bs.length}>
							<BookmarkGrid
								items={bs}
								slug={slug}
								collections={collections}
								onEdit={setEditing}
							/>
						</Section>
					)}
				</>
			)}
			{editing && slug && (
				<BookmarkSheet
					slug={slug}
					bookmark={editing}
					collections={collections}
					allTags={[
						...new Set((marks.data?.bookmarks ?? []).flatMap((b) => b.tags)),
					]}
					onClose={() => setEditing(undefined)}
				/>
			)}
		</Page>
	);
}

/** A heading with its count (a dash-sized skeleton while it loads), then what it lists. */
function Section({
	title,
	count,
	children,
}: {
	title: string;
	count?: number;
	children: ReactNode;
}) {
	const q = useQ();
	return (
		<View className="gap-2.5">
			<View className="flex-row items-baseline gap-1.5">
				<Text className="font-semibold text-[15px] text-foreground">
					{title}
				</Text>
				{count !== undefined && (
					<Text className="font-medium text-[13px]" style={{ color: q.text3 }}>
						{count}
					</Text>
				)}
			</View>
			{children}
		</View>
	);
}

function Faint({ children }: { children: ReactNode }) {
	const q = useQ();
	return (
		<Text className="font-normal text-sm" style={{ color: q.text3 }}>
			{children}
		</Text>
	);
}
