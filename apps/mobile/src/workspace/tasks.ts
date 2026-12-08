import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { useLiveQuery } from "@tanstack/react-db";
import type { TaskItem } from "@zadaci/shared/graphql/operations";
import { toast } from "@zadaci/shared/lib/toast";
import { authClient } from "@/lib/auth";
import { reloadWorkspaceData, workspaceData } from "@/lib/db";
import { openTask } from "@/tasks/context";

/**
 * The workspace's tasks with the people and projects they refer to, read live from the phone's
 * copy, and completing one (shown at once, put back by itself if the server refuses), as the
 * website's task view does.
 */
export function useTasks(slug: string | null) {
	const owner = authClient.useSession().data?.user.id ?? null;
	const c = owner && slug ? workspaceData(owner, slug) : null;
	const tasksQ = useLiveQuery({
		query: (q) => (c ? q.from({ t: c.tasks }) : undefined),
	});
	const projectsQ = useLiveQuery({
		query: (q) => (c ? q.from({ p: c.projects }) : undefined),
	});
	const membersQ = useLiveQuery({
		query: (q) => (c ? q.from({ m: c.members }) : undefined),
	});
	const infoQ = useLiveQuery({
		query: (q) => (c ? q.from({ w: c.info }) : undefined),
	});
	const [refreshing, setRefreshing] = useState(false);

	const ready =
		tasksQ.isReady && projectsQ.isReady && membersQ.isReady && infoQ.isReady;
	const info = infoQ.data?.[0];
	const ws =
		ready && info
			? {
					...info,
					tasks: tasksQ.data as TaskItem[],
					projects: projectsQ.data ?? [],
					members: membersQ.data ?? [],
				}
			: undefined;
	const failed = [tasksQ, projectsQ, membersQ, infoQ].find(
		(x) => x.isLoadingError,
	);
	const error = failed ? "Couldn't load the tasks" : null;
	const tasks = ws?.tasks ?? [];
	const project = (id: string) => ws?.projects.find((p) => p.id === id);
	const meId = ws?.members.find((m) => m.isMe)?.id ?? "";
	const canEdit = (t: TaskItem) => {
		const right = project(t.projectId)?.myAccess;
		return right === "edit" || right === "full";
	};

	const reload = useCallback(
		() => (c ? reloadWorkspaceData(c) : Promise.resolve()),
		[c],
	);
	// back on the screen: fetch again, so changes made elsewhere show
	useFocusEffect(
		useCallback(() => {
			void reload().catch(() => {});
		}, [reload]),
	);
	const refresh = async () => {
		setRefreshing(true);
		await reload().catch(() => {});
		setRefreshing(false);
	};

	function toggle(t: TaskItem) {
		if (!c) return;
		const tx = c.tasks.update(t.id, (d) => {
			d.status = t.status === "completed" ? "todo" : "completed";
		});
		// it's already put back; say why
		tx.when("settled").catch((e?: Error) =>
			toast.error("Couldn't update the task", { desc: e?.message }),
		);
	}

	const open = (t: TaskItem) => openTask(t.id);

	return {
		ws,
		tasks,
		project,
		meId,
		canEdit,
		toggle,
		open,
		error,
		refreshing,
		refresh,
		reload,
	};
}
