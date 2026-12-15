import { router } from "expo-router";
import { createContext, type ReactNode, useContext, useMemo } from "react";
import { Alert } from "react-native";
import {
	CREATE_TASK,
	type ProjectSummary,
	type SettingsMember,
	type TaskItem,
	type TaskPatch,
} from "@zadaci/shared/graphql/operations";
import { hasRight } from "@zadaci/shared/lib/permissions";
import { toast } from "@zadaci/shared/lib/toast";
import { graphql } from "@/lib/api";
import { addTaskOffline, staleTasks, taskData } from "@/lib/db";
import { useOwner, useReload, useRows } from "@/lib/use-data";
import { celebrate } from "@/lib/looks";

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
	/** one change to many tasks, shown at once; rejects (put back) if the server refuses */
	bulk: (ids: string[], patch: TaskPatch) => Promise<void>;
	/** deletes tasks, gone at once; rejects (put back) if the server refuses */
	remove: (ids: string[]) => Promise<void>;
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
	const owner = useOwner();
	const c = owner ? taskData(owner, slug, projectId) : null;
	// a project's own copy is empty until its first visit answers: meanwhile its tasks come from
	// the workspace's copy (Home keeps it on the phone), so the board opens at once
	const ws = owner && projectId ? taskData(owner, slug) : null;
	const own = useRows(c?.tasks);
	const wsTasks = useRows(ws?.tasks);
	const ownMembers = useRows(c?.members);
	const wsMembers = useRows(ws?.members);
	const ownProjects = useRows(c?.projects);
	const wsProjects = useRows(ws?.projects);
	const borrowed = !own.rows && !!wsTasks.rows;
	const tasksR = useMemo(
		() =>
			borrowed
				? {
						...own,
						rows: wsTasks.rows?.filter((t) => t.projectId === projectId),
					}
				: own,
		[borrowed, own, wsTasks, projectId],
	);
	const membersR = ownMembers.rows || !borrowed ? ownMembers : wsMembers;
	const projectsR = ownProjects.rows || !borrowed ? ownProjects : wsProjects;
	const { refreshing, refresh, reload } = useReload(c);

	const value = useMemo<Ctx>(() => {
		const members = membersR.rows ?? [];
		const projects = projectsR.rows ?? [];
		const byProject = new Map(projects.map((p) => [p.id, p]));
		const byMember = new Map(members.map((m) => [m.id, m]));
		const apply = async (task: TaskItem, patch: TaskPatch) => {
			if (!c) return;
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
			// a finished task gets the confetti picked in the coin shop
			if (
				patch.status === "completed" &&
				task.status !== "completed" &&
				!task.parentId
			)
				celebrate();
			const { title, ...rest } = patch;
			// one list of people; the single assignee is its first entry
			if (rest.assigneeIds) rest.assigneeId = rest.assigneeIds[0] ?? null;
			else if (rest.assigneeId !== undefined)
				rest.assigneeIds = rest.assigneeId ? [rest.assigneeId] : [];
			// shown at once; put back by itself if the server refuses
			const home = c.tasks.has(task.id) ? c : ws?.tasks.has(task.id) ? ws : c;
			const tx = home.tasks.update(task.id, (d) => {
				Object.assign(d, rest, title !== undefined && { name: title });
			});
			await tx
				.when("settled")
				.catch((error?: Error) =>
					toast.error("Couldn't update the task", { desc: error?.message }),
				);
		};
		const tasks = tasksR.rows ?? [];
		const here = (ids: string[]) => ids.filter((id) => c?.tasks.has(id));
		const bulk = async (ids: string[], patch: TaskPatch) => {
			const mine = here(ids);
			if (!c || !mine.length) return;
			const { title, ...rest } = patch;
			if (rest.assigneeId !== undefined)
				rest.assigneeIds = rest.assigneeId ? [rest.assigneeId] : [];
			await c.tasks
				.update(mine, { metadata: { bulk: patch } }, (drafts) => {
					for (const d of drafts)
						Object.assign(d, rest, title !== undefined && { name: title });
				})
				.when("settled");
		};
		const remove = async (ids: string[]) => {
			const mine = here(ids);
			if (!c || !mine.length) return;
			await c.tasks.delete(mine).when("settled");
		};
		return {
			slug,
			// My Tasks: only yours
			tasks: assigneeId
				? tasks.filter((t) => t.assigneeIds.includes(assigneeId))
				: tasks,
			loaded: !!tasksR.rows && !!membersR.rows && !!projectsR.rows,
			error:
				tasksR.failed || membersR.failed || projectsR.failed
					? "Couldn't load the tasks"
					: null,
			members,
			projects,
			meId: members.find((m) => m.isMe)?.id ?? "",
			canEdit: (id) => hasRight(byProject.get(id)?.myAccess ?? null, "edit"),
			member: (id) => (id ? byMember.get(id) : undefined),
			project: (id) => byProject.get(id),
			update: apply,
			bulk,
			remove,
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
					if (owner) await staleTasks(owner, slug);
					return createTask;
				} catch (error) {
					// offline: it shows now and goes to the server once there's a connection
					const kept = await addTaskOffline(owner, error);
					if (kept) return kept;
					toast.error("Couldn't add the task", {
						desc: (error as Error).message,
					});
					return null;
				}
			},
			openTask,
			refreshing,
			refresh,
			reload,
		};
	}, [
		slug,
		c,
		ws,
		owner,
		tasksR,
		membersR,
		projectsR,
		assigneeId,
		refreshing,
		refresh,
		reload,
	]);

	return <TaskContext.Provider value={value}>{children}</TaskContext.Provider>;
}
