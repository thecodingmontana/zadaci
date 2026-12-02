import { router } from "expo-router";
import {
	createContext,
	type ReactNode,
	useContext,
	useMemo,
	useState,
} from "react";
import { Alert } from "react-native";
import {
	CREATE_TASK,
	type ProjectSummary,
	type SettingsMember,
	TASKS,
	type TaskItem,
	type TaskPatch,
	UPDATE_TASK,
} from "@zadaci/shared/graphql/operations";
import { hasRight } from "@zadaci/shared/lib/permissions";
import { toast } from "@zadaci/shared/lib/toast";
import { graphql } from "@/lib/api";
import { useQuery } from "@/lib/query";

// The website's task views share one context (components/tasks/context.tsx): the people and
// projects tasks refer to, and changing, adding and opening a task. The app's version also holds
// the tasks themselves and their pull to refresh.

type Ctx = {
	slug: string;
	/** the tasks, with changes not yet confirmed by the server shown at once */
	tasks: TaskItem[];
	/** null until the first answer */
	loaded: boolean;
	error: string | null;
	members: SettingsMember[];
	projects: ProjectSummary[];
	meId: string;
	canEdit: (projectId: string) => boolean;
	update: (task: TaskItem, patch: TaskPatch) => Promise<void>;
	create: (
		input: TaskPatch & {
			projectId: string;
			title: string;
			parentId?: string | null;
		},
	) => Promise<TaskItem | null>;
	/** the app's task page */
	openTask: (id: string) => void;
	member: (id: string | null) => SettingsMember | undefined;
	project: (id: string) => ProjectSummary | undefined;
	/** pull to refresh: every view's vertical scroll takes these */
	refreshing: boolean;
	refresh: () => Promise<void>;
	reload: () => Promise<void>;
};

const TaskContext = createContext<Ctx | null>(null);

export function useTaskView() {
	const ctx = useContext(TaskContext);
	if (!ctx) throw new Error("useTaskView outside TaskViewProvider");
	return ctx;
}

/** Opens a task's page from anywhere (lists outside a provider, notifications). */
export const openTask = (id: string) =>
	router.push({ pathname: "/task/[id]", params: { id } });

/** A project's (or the whole workspace's) tasks, and the actions every view uses. */
export function TaskViewProvider({
	slug,
	projectId,
	assigneeId,
	children,
}: {
	slug: string;
	projectId?: string;
	/** My Tasks: only yours, and new ones go to you */
	assigneeId?: string;
	children: ReactNode;
}) {
	const q = useQuery(TASKS, { slug, projectId, assigneeId });
	// edits shown at once, until the server's list comes back with them
	const [pending, setPending] = useState<Record<string, Partial<TaskItem>>>({});
	const ws = q.data?.workspace;

	const value = useMemo<Ctx>(() => {
		const members = ws?.members ?? [];
		const projects = ws?.projects ?? [];
		const byProject = new Map(projects.map((p) => [p.id, p]));
		const byMember = new Map(members.map((m) => [m.id, m]));
		const reload = async () => {
			await q.reload();
		};
		const apply = async (task: TaskItem, patch: TaskPatch) => {
			const open = task.subtaskCount - task.subtaskDone;
			// completing a task with open subtasks asks first, as on the website
			if (
				patch.status === "completed" &&
				task.status !== "completed" &&
				open > 0 &&
				!(await new Promise<boolean>((answer) =>
					Alert.alert(
						"Complete this task?",
						`It still has ${open} open subtask${open === 1 ? "" : "s"}.`,
						[
							{ text: "Cancel", style: "cancel", onPress: () => answer(false) },
							{ text: "Complete", onPress: () => answer(true) },
						],
					),
				))
			)
				return;
			const { title, ...rest } = patch;
			// one list of people; the single assignee is its first entry
			if (rest.assigneeIds) rest.assigneeId = rest.assigneeIds[0] ?? null;
			else if (rest.assigneeId !== undefined)
				rest.assigneeIds = rest.assigneeId ? [rest.assigneeId] : [];
			setPending((p) => ({
				...p,
				[task.id]: {
					...p[task.id],
					...(rest as Partial<TaskItem>),
					...(title !== undefined && { name: title }),
				},
			}));
			try {
				await graphql(UPDATE_TASK, { slug, id: task.id, patch });
				await reload();
			} catch (error) {
				toast.error("Couldn't update the task", {
					desc: (error as Error).message,
				});
			}
			setPending(({ [task.id]: _, ...others }) => others);
		};
		return {
			slug,
			tasks: (ws?.tasks ?? []).map((t) =>
				pending[t.id] ? ({ ...t, ...pending[t.id] } as TaskItem) : t,
			),
			loaded: !!ws,
			error: q.error,
			members,
			projects,
			meId: members.find((m) => m.isMe)?.id ?? "",
			canEdit: (id) => hasRight(byProject.get(id)?.myAccess ?? null, "edit"),
			member: (id) => (id ? byMember.get(id) : undefined),
			project: (id) => byProject.get(id),
			update: apply,
			create: async (input) => {
				const withMe =
					assigneeId && input.assigneeId === undefined
						? { ...input, assigneeId }
						: input;
				try {
					const { createTask } = await graphql(CREATE_TASK, {
						slug,
						input: withMe,
					});
					await reload();
					return createTask;
				} catch (error) {
					toast.error("Couldn't add the task", {
						desc: (error as Error).message,
					});
					return null;
				}
			},
			openTask,
			refreshing: q.refreshing,
			refresh: q.refresh,
			reload,
		};
	}, [slug, ws, pending, q, assigneeId]);

	return <TaskContext.Provider value={value}>{children}</TaskContext.Provider>;
}
