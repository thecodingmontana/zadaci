import type { TaskItem } from "@zadaci/shared/graphql/operations";
import { toast } from "@zadaci/shared/lib/toast";
import { openTask } from "@/tasks/context";
import { useTasksData } from "./data";

/**
 * The workspace's tasks with the people and projects they refer to, and completing one (shown at
 * once, put back by itself if the server refuses), as the website's task view does.
 */
export function useTasks(slug: string | null) {
	const { data, collections: c, ...q } = useTasksData(slug);
	const ws = data?.workspace;
	const tasks = ws?.tasks ?? [];
	const project = (id: string) => ws?.projects.find((p) => p.id === id);
	const meId = ws?.members.find((m) => m.isMe)?.id ?? "";
	const canEdit = (t: TaskItem) => {
		const right = project(t.projectId)?.myAccess;
		return right === "edit" || right === "full";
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

	return { ...q, ws, tasks, project, meId, canEdit, toggle, open };
}
