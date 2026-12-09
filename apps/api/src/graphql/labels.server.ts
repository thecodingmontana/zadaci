import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { db, tables } from "@zadaci/db";
import {
	LABEL_COLORS,
	LABEL_IDS,
	LABELS,
	type Label,
	labelColor,
} from "@zadaci/shared/lib/tasks";
import { badInput, type GraphQLContext } from "./schema.server";
import { parse, requireWorkspace } from "./settings.server";

// Labels: the built-in eight, then the workspace's own (the tag table), made from any label
// picker's "New label". Tasks keep label ids, so a built-in's id is its name and a custom
// one's is its row id.

export const labelsTypeDefs = /* GraphQL */ `
	type Label {
		id: ID!
		name: String!
		"a CSS colour, var(--q-…)"
		c: String!
	}

	extend type Workspace {
		"the built-in labels, then the workspace's own"
		labels: [Label!]!
	}

	extend type Mutation {
		"a new label for the workspace (or the one with that name already)"
		createLabel(slug: String!, name: String!, color: String): Label!
	}
`;

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

const customLabels = async (
	workspaceId: string,
	q: typeof db | Tx = db,
): Promise<Label[]> =>
	(
		await q
			.select({
				id: tables.tag.id,
				name: tables.tag.name,
				color: tables.tag.color,
			})
			.from(tables.tag)
			.where(
				and(
					eq(tables.tag.workspace_id, workspaceId),
					isNull(tables.tag.deleted_at),
				),
			)
			.orderBy(asc(tables.tag.created_at))
	).map((t) => ({ id: t.id, name: t.name, c: labelColor(t.color) }));

/** The workspace's labels: built-ins first, then its own in the order they were made. */
export const workspaceLabels = async (
	workspaceId: string,
): Promise<Label[]> => [...LABELS, ...(await customLabels(workspaceId))];

/** Refuses label ids that are neither built-in nor this workspace's own. */
export async function checkLabels(
	workspaceId: string,
	ids: string[] | null | undefined,
) {
	const custom = (ids ?? []).filter((id) => !LABEL_IDS.includes(id));
	if (!custom.length) return;
	const found = await db
		.select({ id: tables.tag.id })
		.from(tables.tag)
		.where(
			and(
				eq(tables.tag.workspace_id, workspaceId),
				inArray(tables.tag.id, custom),
				isNull(tables.tag.deleted_at),
			),
		);
	if (found.length !== new Set(custom).size) badInput("Unknown label");
}

const newLabel = z.object({
	name: z
		.string()
		.trim()
		.min(1, "Give the label a name")
		.max(40, "Up to 40 characters"),
	color: z.enum(LABEL_COLORS).nullish(),
});

export const labelsResolvers = {
	Workspace: {
		labels: (w: { id: string }) => workspaceLabels(w.id),
	},
	Mutation: {
		createLabel: async (
			_: unknown,
			args: { slug: string; name: string; color?: string | null },
			ctx: GraphQLContext,
		) => {
			const { name, color } = parse(newLabel, args);
			const { workspace } = await requireWorkspace(
				ctx,
				args.slug,
				"workspaceContent",
			);
			return db.transaction(async (tx) => {
				// one new label per workspace at a time, so the name check and the cap both hold
				await tx.execute(
					sql`select pg_advisory_xact_lock(hashtext(${`labels:${workspace.id}`}))`,
				);
				const all = [...LABELS, ...(await customLabels(workspace.id, tx))];
				const same = all.find(
					(l) => l.name.toLowerCase() === name.toLowerCase(),
				);
				if (same) return same;
				if (all.length >= LABELS.length + 50)
					badInput("A workspace can have up to 50 labels of its own");
				// no colour picked: the next in the palette after the last label made
				const pick =
					color ??
					LABEL_COLORS[(all.length - LABELS.length) % LABEL_COLORS.length];
				const [row] = await tx
					.insert(tables.tag)
					.values({ workspace_id: workspace.id, name, color: pick })
					.returning({ id: tables.tag.id });
				if (!row) badInput("Couldn't add the label");
				return { id: row.id, name, c: labelColor(pick) };
			});
		},
	},
};
