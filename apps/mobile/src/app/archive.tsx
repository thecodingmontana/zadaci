import { useState, type ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import {
	ARCHIVE,
	ARCHIVE_PROJECT,
	ARCHIVE_TASK,
	DELETE_PROJECT,
	DELETE_TASKS,
	SHELL,
} from "@zadaci/shared/graphql/operations";
import { can, hasRight } from "@zadaci/shared/lib/permissions";
import { PSTAT } from "@zadaci/shared/lib/projects";
import { ago } from "@zadaci/shared/lib/time";
import { toast } from "@zadaci/shared/lib/toast";
import { Icon, iconOf } from "@/icons";
import { graphql } from "@/lib/api";
import { projectData, staleTasks } from "@/lib/db";
import { useQuery } from "@/lib/query";
import { useOwner } from "@/lib/use-data";
import { useWorkspace } from "@/lib/workspaces";
import { ConfirmModal } from "@/settings/confirm";
import { openTask } from "@/tasks/context";
import { Seg } from "@/tasks/workspace-tasks";
import { Empty, projectColor, SkeletonRows } from "@/workspace/parts";
import { Page, PageHead } from "@/workspace/shell";
import { StatusIcon, useQ } from "@/workspace/task-bits";

// Archived tasks and projects, as the website's (routes/_authed/w/$slug/archive.tsx): restored
// or deleted for good. Both show at once and come back if the server refuses.

type Pending = { title: string; body: string; run: () => Promise<unknown> };

export default function Archive() {
	const slug = useWorkspace();
	const owner = useOwner();
	const vars = slug ? { slug } : null;
	const page = useQuery(ARCHIVE, vars);
	const settings = useQuery(SHELL, vars).data?.workspace?.settings;
	const [tab, setTab] = useState<"tasks" | "projects">("tasks");
	const [pending, setPending] = useState<Pending | null>(null);
	const w = page.data?.workspace;
	const ws = slug ?? "";
	// a restored or deleted item: the lists elsewhere fetch again
	const stale = () => {
		if (!owner || !slug) return;
		void staleTasks(owner, slug);
		void projectData(owner, slug).reload();
	};
	const run = <T,>(
		send: () => Promise<T>,
		edit: Parameters<typeof page.change>[1],
	) =>
		page.change(send, edit).then((v) => {
			stale();
			return v;
		});

	const title = (id: string) => w?.projects.find((p) => p.id === id)?.title;
	const tasks = (w?.tasks ?? [])
		.filter((t) => t.archivedAt)
		.sort((a, b) => (b.archivedAt ?? "").localeCompare(a.archivedAt ?? ""));
	const projects = w?.archivedProjects ?? [];
	const when = (at: string | null) => (at ? `Archived ${ago(at)}` : "Archived");
	const dropTask = (id: string) => (d: NonNullable<typeof page.data>) => {
		if (d.workspace)
			d.workspace.tasks = d.workspace.tasks.filter((t) => t.id !== id);
	};
	const dropProject = (id: string) => (d: NonNullable<typeof page.data>) => {
		if (d.workspace)
			d.workspace.archivedProjects = d.workspace.archivedProjects.filter(
				(p) => p.id !== id,
			);
	};

	let body: ReactNode;
	if (!w)
		body = page.error ? (
			<Text className="font-normal text-sm text-danger">{page.error}</Text>
		) : (
			<View className="-mx-4">
				<SkeletonRows rows={5} />
			</View>
		);
	else if (tab === "tasks")
		body = tasks.length ? (
			<Panel>
				{tasks.map((t) => (
					<Row
						key={t.id}
						lead={<StatusIcon status={t.status} size={15} />}
						title={t.name}
						sub={`${t.key} · ${title(t.projectId) ?? ""}`}
						when={when(t.archivedAt)}
						onRestore={() =>
							run(
								() =>
									graphql(ARCHIVE_TASK, {
										slug: ws,
										id: t.id,
										archived: false,
									}),
								dropTask(t.id),
							)
								.then(() =>
									toast.success(`Restored “${t.name}”`, {
										action: { label: "Open", onClick: () => openTask(t.id) },
									}),
								)
								.catch((e?: Error) =>
									toast.error("Couldn't restore the task", {
										desc: e?.message,
									}),
								)
						}
						onDelete={() =>
							setPending({
								title: "Delete task permanently?",
								body: `${t.name}, its subtasks, comments, and attachments will be deleted for everyone. This can't be undone.`,
								run: () =>
									toast.promise(
										run(
											() => graphql(DELETE_TASKS, { slug: ws, ids: [t.id] }),
											dropTask(t.id),
										),
										{
											loading: `Deleting “${t.name}”…`,
											success: `Deleted “${t.name}”`,
											error: "Couldn't delete the task",
										},
									),
							})
						}
					/>
				))}
			</Panel>
		) : (
			<Empty
				icon="solar:archive-linear"
				title="No archived tasks"
				hint="Archive finished or abandoned tasks to keep boards focused. They wait here until you restore them."
			/>
		);
	else
		body = projects.length ? (
			<Panel>
				{projects.map((p) => {
					const total =
						w.projectStats.find((s) => s.projectId === p.id)?.total ?? 0;
					return (
						<Row
							key={p.id}
							lead={
								<Icon
									name={iconOf(p.icon ?? "icon-[solar--folder-linear]")}
									size={15}
									color={projectColor(p.color)}
								/>
							}
							title={p.title}
							sub={`${total} task${total === 1 ? "" : "s"} · ${PSTAT[p.status as keyof typeof PSTAT]?.name ?? p.status}`}
							when={when(p.archivedAt)}
							onRestore={
								hasRight(p.myAccess, "edit")
									? () =>
											toast
												.promise(
													run(
														() =>
															graphql(ARCHIVE_PROJECT, {
																slug: ws,
																projectId: p.id,
																archived: false,
															}),
														dropProject(p.id),
													),
													{
														loading: `Restoring ${p.title}…`,
														success: `Restored ${p.title}`,
														error: "Couldn't restore the project",
													},
												)
												.catch(() => {})
									: undefined
							}
							onDelete={
								can(w.role, "deleteProjects", settings)
									? () =>
											setPending({
												title: `Delete ${p.title}?`,
												body: `${total} task${total === 1 ? "" : "s"}, their comments, and files will be deleted for everyone. This can't be undone.`,
												run: () =>
													toast.promise(
														run(
															() =>
																graphql(DELETE_PROJECT, {
																	slug: ws,
																	projectId: p.id,
																}),
															dropProject(p.id),
														),
														{
															loading: `Deleting ${p.title}…`,
															success: `Deleted ${p.title}`,
															error: "Couldn't delete the project",
														},
													),
											})
									: undefined
							}
						/>
					);
				})}
			</Panel>
		) : (
			<Empty
				icon="solar:archive-linear"
				title="No archived projects"
				hint="Archived projects disappear from the sidebar and project lists but keep every task, file, and comment."
			/>
		);

	return (
		<Page
			title="Archive"
			back
			refreshing={page.refreshing}
			onRefresh={page.refresh}
		>
			<PageHead
				title="Archive"
				sub="Archived work is hidden everywhere else. Restore it any time, or delete it for good."
			/>
			<View className="flex-row">
				<Seg
					value={tab}
					options={[
						["tasks", `Tasks${w ? ` ${tasks.length}` : ""}`],
						["projects", `Projects${w ? ` ${projects.length}` : ""}`],
					]}
					onPick={setTab}
				/>
			</View>
			{body}
			<ConfirmModal
				open={!!pending}
				onOpenChange={(o) => !o && setPending(null)}
				title={pending?.title ?? ""}
				body={pending?.body ?? ""}
				ok="Delete permanently"
				danger
				onConfirm={() => pending?.run()}
			/>
		</Page>
	);
}

function Panel({ children }: { children: ReactNode }) {
	return (
		<View className="overflow-hidden rounded-2xl border border-border bg-surface">
			{children}
		</View>
	);
}

function Row({
	lead,
	title,
	sub,
	when,
	onRestore,
	onDelete,
}: {
	lead: ReactNode;
	title: string;
	sub: string;
	when: string;
	onRestore?: () => void;
	onDelete?: () => void;
}) {
	const q = useQ();
	return (
		<View className="min-h-14 flex-row items-center gap-3 border-b border-border px-3.5 py-2.5">
			{lead}
			<View className="min-w-0 flex-1">
				<Text numberOfLines={1} className="font-medium text-sm text-foreground">
					{title}
				</Text>
				<Text
					numberOfLines={1}
					className="font-normal text-xs"
					style={{ color: q.text3 }}
				>
					{sub} · {when}
				</Text>
			</View>
			{onRestore && (
				<Pressable
					accessibilityRole="button"
					onPress={onRestore}
					className="h-8 flex-row items-center gap-1.5 rounded-lg border border-border px-2.5"
				>
					<Icon name="solar:restart-linear" size={13} color={q.text2} />
					<Text className="font-medium text-sm text-foreground">Restore</Text>
				</Pressable>
			)}
			{onDelete && (
				<Pressable
					accessibilityRole="button"
					accessibilityLabel="Delete permanently"
					onPress={onDelete}
					className="size-8 items-center justify-center"
				>
					<Icon
						name="solar:trash-bin-minimalistic-linear"
						size={16}
						color={q.red}
					/>
				</Pressable>
			)}
		</View>
	);
}
