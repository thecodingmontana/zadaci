import { useState } from "react";
import {
	TASKS,
	type TaskItem,
	UPDATE_TASK,
} from "@zadaci/shared/graphql/operations";
import { toast } from "@zadaci/shared/lib/toast";
import { graphql } from "@/lib/api";
import { useQuery } from "@/lib/query";
import { openOnWebsite } from "@/lib/website";

/**
 * The workspace's tasks with the people and projects they refer to, and completing one (shown at
 * once, put back if the server refuses), as the website's task view does.
 */
export function useTasks(slug: string | null) {
	const q = useQuery(TASKS, slug ? { slug } : null);
	// ticks waiting on the server, so the list shows them straight away
	const [pending, setPending] = useState<Record<string, string>>({});
	const ws = q.data?.workspace;
	const tasks = (ws?.tasks ?? []).map((t) =>
		pending[t.id] ? { ...t, status: pending[t.id] } : t,
	);
	const project = (id: string) => ws?.projects.find((p) => p.id === id);
	const meId = ws?.members.find((m) => m.isMe)?.id ?? "";
	const canEdit = (t: TaskItem) => {
		const right = project(t.projectId)?.myAccess;
		return right === "edit" || right === "full";
	};

	async function toggle(t: TaskItem) {
		if (!slug) return;
		const status = t.status === "completed" ? "todo" : "completed";
		setPending((p) => ({ ...p, [t.id]: status }));
		try {
			await graphql(UPDATE_TASK, { slug, id: t.id, patch: { status } });
			await q.reload();
		} catch (e) {
			toast.error("Couldn't update the task", { desc: (e as Error).message });
		}
		setPending(({ [t.id]: _, ...rest }) => rest);
	}

	// shortcut: a task opens on the website until the app has its own task screen
	const open = (t: TaskItem) =>
		openOnWebsite(`/w/${slug}/my-tasks?task=${t.id}`);

	return { ...q, ws, tasks, project, meId, canEdit, toggle, open };
}
