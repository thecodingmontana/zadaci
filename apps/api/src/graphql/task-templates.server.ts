import { and, asc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { db, tables } from "@zadaci/db";
import { can } from "@zadaci/shared/lib/permissions";
import { badInput, forbidden, type GraphQLContext } from "./schema.server";
import { requireWorkspace } from "./settings.server";
import { requireTask } from "./tasks.server";

// Task templates (ZAD-166): save a task with its subtasks' names as "Bug report", then pick it in
// New task in any project of the workspace. createTask(templateId) fills in what was left blank.

export const taskTemplatesTypeDefs = /* GraphQL */ `
	type TaskTemplate {
		id: ID!
		name: String!
		title: String!
		description: String
		priority: String!
		labels: [String!]!
		estimate: String
		"the subtasks' names, made with the task"
		subtasks: [String!]!
		"the viewer may delete it (its author, or someone who manages everyone's content)"
		canDelete: Boolean!
	}

	extend type Workspace {
		taskTemplates: [TaskTemplate!]!
	}

	extend type Mutation {
		"saves the task (and its subtasks' names) as a template"
		saveTaskTemplate(slug: String!, taskId: ID!, name: String!): TaskTemplate!
		deleteTaskTemplate(slug: String!, id: ID!): Boolean!
	}
`;

/** Enough for any workspace's kinds of task; past it the New task list stops being useful. */
const MAX_TEMPLATES = 50;
const NAME = z.string().trim().min(1, "Give the template a name").max(100);

type Template = typeof tables.task_template.$inferSelect;
type Viewer = { role?: string; memberId?: string | null; settings?: unknown };

const view = (t: Template, w: Viewer) => ({
	...t,
	canDelete:
		t.created_by === w.memberId || can(w.role, "manageAllContent", w.settings),
});

/** The workspace's template, or null (for createTask). */
export async function findTemplate(workspaceId: string, id: string) {
	const [t] = await db
		.select()
		.from(tables.task_template)
		.where(
			and(
				eq(tables.task_template.id, id),
				eq(tables.task_template.workspace_id, workspaceId),
			),
		);
	return t ?? null;
}

export const taskTemplatesResolvers = {
	Workspace: {
		taskTemplates: async (w: Viewer & { id: string }) =>
			(
				await db
					.select()
					.from(tables.task_template)
					.where(eq(tables.task_template.workspace_id, w.id))
					.orderBy(asc(tables.task_template.name))
			).map((t) => view(t, w)),
	},
	Mutation: {
		saveTaskTemplate: async (
			_: unknown,
			args: { slug: string; taskId: string; name: string },
			ctx: GraphQLContext,
		) => {
			const name = NAME.safeParse(args.name);
			if (!name.success) badInput(name.error.issues[0]?.message ?? "Name it");
			// a template is workspace-wide content, made from a task the viewer can see
			const { workspace, task } = await requireTask(
				ctx,
				args.slug,
				args.taskId,
				"view",
			);
			if (!can(workspace.role, "workspaceContent", workspace.settings))
				forbidden();
			if (task.parent_task_id) badInput("Save the task the subtask belongs to");
			const [subtasks, count] = await Promise.all([
				db
					.select({ name: tables.task.name })
					.from(tables.task)
					.where(
						and(
							eq(tables.task.parent_task_id, task.id),
							isNull(tables.task.deleted_at),
						),
					)
					.orderBy(asc(tables.task.sort_order)),
				db.$count(
					tables.task_template,
					eq(tables.task_template.workspace_id, workspace.id),
				),
			]);
			if (count >= MAX_TEMPLATES)
				badInput(`A workspace keeps up to ${MAX_TEMPLATES} templates`);
			const [saved] = await db
				.insert(tables.task_template)
				.values({
					workspace_id: workspace.id,
					name: name.data,
					title: task.name,
					description: task.description,
					priority: task.priority,
					labels: task.labels,
					estimate: task.estimate,
					subtasks: subtasks.map((s) => s.name),
					created_by: workspace.memberId,
				})
				.returning();
			if (!saved) badInput("Couldn't save the template");
			return view(saved, workspace);
		},

		deleteTaskTemplate: async (
			_: unknown,
			args: { slug: string; id: string },
			ctx: GraphQLContext,
		) => {
			const { workspace } = await requireWorkspace(ctx, args.slug);
			const t = await findTemplate(workspace.id, args.id);
			if (!t) return false;
			if (!view(t, workspace).canDelete) forbidden();
			await db
				.delete(tables.task_template)
				.where(eq(tables.task_template.id, t.id));
			return true;
		},
	},
};
