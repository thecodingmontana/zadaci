import { NOTIFICATION_COUNTS } from "@zadaci/shared/graphql/operations";
import { inboxData, projectData, taskData } from "@/lib/db";
import { loadQuery } from "@/lib/query";
import { useOwner, useReload, useRows } from "@/lib/use-data";

// The website's queries, answered from the phone's collections (lib/db.ts) in the same shape, so
// a screen reads `data.workspace` as before: undefined until there's something to show.

const failure = (failed: boolean, what: string) =>
	failed ? `Couldn't load the ${what}` : null;

/** PROJECTS: the workspace's projects with their progress, people and teams. */
export function useProjectsData(slug: string | null) {
	const owner = useOwner();
	const c = owner && slug ? projectData(owner, slug) : null;
	const projects = useRows(c?.projects);
	const stats = useRows(c?.stats);
	const members = useRows(c?.members);
	const teams = useRows(c?.teams);
	const info = useRows(c?.info);
	const r = useReload(c);
	const w = info.rows?.[0];
	const workspace =
		w && projects.rows && stats.rows && members.rows && teams.rows
			? {
					...w,
					projects: projects.rows,
					projectStats: stats.rows,
					members: members.rows,
					teams: teams.rows,
				}
			: undefined;
	const failed = [projects, stats, members, teams, info].some((x) => x.failed);
	return {
		data: workspace && { workspace },
		error: failure(failed, "projects"),
		...r,
	};
}

/** TASKS for the whole workspace: tasks with the projects and people they refer to. */
export function useTasksData(slug: string | null) {
	const owner = useOwner();
	const c = owner && slug ? taskData(owner, slug) : null;
	const tasks = useRows(c?.tasks);
	const projects = useRows(c?.projects);
	const members = useRows(c?.members);
	const info = useRows(c?.info);
	const r = useReload(c);
	const w = info.rows?.[0];
	const workspace =
		w && tasks.rows && projects.rows && members.rows
			? {
					...w,
					tasks: tasks.rows,
					projects: projects.rows,
					members: members.rows,
				}
			: undefined;
	const failed = [tasks, projects, members, info].some((x) => x.failed);
	return {
		data: workspace && { workspace },
		error: failure(failed, "tasks"),
		collections: c,
		...r,
	};
}

/** NOTIFICATIONS (read and unread), and changing whether one is read, shown at once. */
export function useInboxData(slug: string | null) {
	const owner = useOwner();
	const c = owner && slug ? inboxData(owner, slug) : null;
	const n = useRows(c?.notifications);
	const r = useReload(c);
	const notifications = n.rows;
	/** Marks some read or unread; settles when the server has it (or it's been put back). */
	const setRead = (ids: string[], read: boolean) => {
		if (!c || !ids.length) return Promise.resolve();
		const tx = c.notifications.update(ids, (drafts) => {
			for (const d of drafts) d.read = read;
		});
		// the tab bar's Alerts badge is its own answer, so it's fetched again
		return tx.when("settled").then(() => {
			if (owner && slug)
				loadQuery(owner, NOTIFICATION_COUNTS, { slug }).catch(() => {});
		});
	};
	return {
		data: notifications && { workspace: { notifications } },
		error: failure(n.failed, "notifications"),
		setRead,
		...r,
	};
}
