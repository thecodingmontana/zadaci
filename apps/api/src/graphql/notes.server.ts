import { createError } from "evlog";
import {
	and,
	asc,
	desc,
	eq,
	getTableColumns,
	inArray,
	isNull,
	or,
	sql,
} from "drizzle-orm";
import type { PgUpdateSetSource } from "drizzle-orm/pg-core";
import { GraphQLError } from "graphql";
import { z } from "zod";
import { db, tables } from "@zadaci/db";
import { generateNanoId } from "@zadaci/db/utils";
import { isCover } from "@zadaci/shared/lib/note-covers";
import { checkDoc, mentionedIds } from "../lib/note-doc";
import { isShortMapLink } from "@zadaci/shared/lib/note-embeds";
import {
	can,
	hasRight,
	type ProjectRight,
} from "@zadaci/shared/lib/permissions";
import { pstat } from "@zadaci/shared/lib/projects";
import { notify } from "./activity.server";
import { visibleBookmarks } from "./bookmarks.server";
import { viewerRight } from "./projects.server";
import {
	badInput,
	findWorkspaces,
	forbidden,
	type GraphQLContext,
	projectScope,
	requireUser,
} from "./schema.server";
import { cloudinary, parse, signCloudinary } from "./settings.server";
import { commentRows, oneComment, shape } from "./task-extras.server";

// Notes are pages, Notion style: any page can hold sub-pages (parent_id), so the sidebar
// is a tree and grouping is nesting. A page linked to a project follows that project's
// sharing; other pages are open to the workspace's members (not guests).

type NoteRow = typeof tables.note.$inferSelect;
/** what lists need: everything but the document body */
type NoteMeta = Omit<NoteRow, "doc">;
type Workspace = Awaited<ReturnType<typeof findWorkspaces>>[number];

export const notesTypeDefs = /* GraphQL */ `
	type Note {
		id: ID!
		parentId: ID
		sortOrder: Float!
		icon: String
		"a gallery colour or gradient (gallery:<key>) or an image URL"
		cover: String
		coverY: Int!
		title: String!
		projectId: ID
		"Tiptap JSON; only loaded when asked for"
		doc: JSON
		"first lines of plain text, for lists and search results"
		excerpt: String!
		createdBy: ID!
		updatedBy: ID
		createdAt: String!
		updatedAt: String!
		canEdit: Boolean!
		canComment: Boolean!
		"the author and admins (or full access on the linked project) may delete"
		canDelete: Boolean!
		"only the author sees it"
		isPrivate: Boolean!
		"starred by the viewer"
		isFavorite: Boolean!
		"the viewer wrote it (only they can make it private)"
		isAuthor: Boolean!
		comments: [TaskComment!]!
	}

	input NewNote {
		parentId: ID
		title: String
		icon: String
		projectId: ID
	}

	input NotePatch {
		title: String
		icon: String
		doc: JSON
		projectId: ID
		"only the author can make a page private or shared again"
		isPrivate: Boolean
		"null removes the cover"
		cover: String
		coverY: Int
	}

	extend type Query {
		"every page the viewer can see, without bodies (the sidebar tree)"
		notes(slug: String!): [Note!]!
		note(slug: String!, id: ID!): Note
	}

	"a task or bookmark shown as a card inside a page"
	type NoteEmbed {
		kind: String!
		id: ID!
		title: String!
		"the project of a task, the site of a bookmark"
		sub: String
		"a task's status; a project's colour; a note's icon"
		status: String
		"where the card opens: a task in the app, or the bookmark's link"
		href: String!
	}

	extend type Query {
		"the full Google Maps link behind a maps.app.goo.gl short link, so it can be embedded"
		expandMapLink(url: String!): String!
		"null when the item is gone or the viewer can't see it"
		noteEmbed(slug: String!, kind: String!, id: ID!): NoteEmbed
	}

	extend type Mutation {
		createNote(slug: String!, input: NewNote!): Note!
		"baseUpdatedAt: when the editor last loaded the page, to catch someone else's newer save"
		updateNote(
			slug: String!
			id: ID!
			patch: NotePatch!
			baseUpdatedAt: String
		): Note!
		"parentId null moves the page to the top level; sortOrder places it among its new siblings"
		moveNote(slug: String!, id: ID!, parentId: ID, sortOrder: Float!): Note!
		duplicateNote(slug: String!, id: ID!): Note!
		"removes the page and everything under it"
		deleteNote(slug: String!, id: ID!): Boolean!
		addNoteComment(
			slug: String!
			noteId: ID!
			text: String!
			quote: String
			parentId: ID
		): TaskComment!
		resolveNoteComment(slug: String!, id: ID!, resolved: Boolean!): TaskComment!
		"a signed slot for the page's pictures; file: true takes any file (attachments, audio)"
		noteCoverUpload(slug: String!, id: ID!, file: Boolean): CloudinaryUpload!
		"stars or unstars a page; returns whether it's now starred"
		toggleNoteFavorite(slug: String!, id: ID!): Boolean!
	}
`;

const coverFolder = (noteId: string) => `zadaci/notes/${noteId}`;

const TITLE = z.string().trim().max(200, "Keep titles under 200 characters");
const ICON = z.string().trim().max(16).nullable();

/**
 * The right on something open to the workspace (an unlinked page, an unsorted bookmark):
 * admins and its author have full access, members edit, guests can't see it.
 */
export const openRight = (
	workspace: Workspace,
	createdBy: string,
): ProjectRight | null =>
	!can(workspace.role, "workspaceContent", workspace.settings)
		? null
		: can(workspace.role, "manageAllContent", workspace.settings) ||
			  createdBy === workspace.memberId
			? "full"
			: "edit";

const hiddenFrom = (workspace: Workspace, note: NoteRow) =>
	note.private && note.created_by !== workspace.memberId;

/** What the viewer may do on a page, or null when they can't see it. */
async function noteRight(workspace: Workspace, note: NoteRow) {
	if (hiddenFrom(workspace, note)) return null;
	if (note.project_id) {
		const [project] = await db
			.select()
			.from(tables.project)
			.where(
				and(
					eq(tables.project.id, note.project_id),
					isNull(tables.project.deleted_at),
				),
			);
		if (project) return viewerRight(workspace, project);
		// its project was deleted: don't fall back to "every member", only admins can clean up
		return can(workspace.role, "manageAllProjects", workspace.settings)
			? "full"
			: null;
	}
	return openRight(workspace, note.created_by);
}

export async function workspaceOf(ctx: GraphQLContext, slug: string) {
	const user = requireUser(ctx);
	const [workspace] = await findWorkspaces(user.id, slug);
	if (!workspace)
		throw new GraphQLError("Workspace not found", {
			extensions: { code: "NOT_FOUND" },
		});
	return { user, workspace };
}

/** A page the viewer can see, failing like a missing page when they can't. */
export async function requireNote(
	ctx: GraphQLContext,
	slug: string,
	id: string,
	need: ProjectRight = "view",
) {
	const { user, workspace } = await workspaceOf(ctx, slug);
	const [note] = await db
		.select()
		.from(tables.note)
		.where(
			and(
				eq(tables.note.id, id),
				eq(tables.note.workspace_id, workspace.id),
				isNull(tables.note.deleted_at),
			),
		);
	if (!note) badInput("Note not found");
	const right = await noteRight(workspace, note);
	if (!right) badInput("Note not found");
	if (!hasRight(right, need)) forbidden();
	return { user, workspace, note, right };
}

/**
 * A task, project, note or bookmark as a card, if this member may see it (null if not): for a
 * page's embeds and things shared in chat. Only { kind, id } is stored; each reader gets their own.
 */
export async function findEmbed(
	workspace: Workspace,
	slug: string,
	kind: string,
	id: string,
) {
	if (kind === "task") {
		const [t] = await db
			.select({
				id: tables.task.id,
				name: tables.task.name,
				status: tables.task.status,
				projectId: tables.project.id,
				project: tables.project.title,
			})
			.from(tables.task)
			.innerJoin(tables.project, eq(tables.project.id, tables.task.project_id))
			.where(
				and(
					eq(tables.task.id, id),
					eq(tables.project.workspace_id, workspace.id),
					isNull(tables.task.deleted_at),
					isNull(tables.project.deleted_at),
					projectScope(workspace),
				),
			);
		return t
			? {
					kind: "task",
					id: t.id,
					title: t.name,
					sub: t.project,
					status: t.status,
					href: `/w/${slug}/p/${t.projectId}?task=${t.id}`,
				}
			: null;
	}
	if (kind === "project") {
		const [p] = await db
			.select({
				id: tables.project.id,
				title: tables.project.title,
				status: tables.project.status,
				color: tables.project.color,
			})
			.from(tables.project)
			.where(
				and(
					eq(tables.project.id, id),
					eq(tables.project.workspace_id, workspace.id),
					isNull(tables.project.deleted_at),
					projectScope(workspace),
				),
			);
		return p
			? {
					kind: "project",
					id: p.id,
					title: p.title,
					sub: pstat(p.status).name,
					status: p.color,
					href: `/w/${slug}/p/${p.id}`,
				}
			: null;
	}
	if (kind === "bookmark") {
		const rows = await db
			.select({
				id: tables.bookmark.id,
				title: tables.bookmark.title,
				url: tables.bookmark.url,
				site: tables.bookmark.site,
				created_by: tables.bookmark.created_by,
				private: tables.bookmark.private,
			})
			.from(tables.bookmark)
			.where(
				and(
					eq(tables.bookmark.id, id),
					eq(tables.bookmark.workspace_id, workspace.id),
					isNull(tables.bookmark.deleted_at),
				),
			);
		const [b] = await visibleBookmarks(workspace, rows);
		return b
			? {
					kind: "bookmark",
					id: b.id,
					title: b.title,
					sub: b.site,
					status: null,
					href: b.url,
				}
			: null;
	}
	if (kind === "note") {
		const [note] = await db
			.select()
			.from(tables.note)
			.where(
				and(
					eq(tables.note.id, id),
					eq(tables.note.workspace_id, workspace.id),
					isNull(tables.note.deleted_at),
				),
			);
		return note && (await noteRight(workspace, note))
			? {
					kind: "note",
					id: note.id,
					title: note.title?.trim() || "Untitled",
					sub: null,
					status: note.icon,
					href: `/w/${slug}/notes/${note.id}`,
				}
			: null;
	}
	badInput("Unknown embed");
}

/** At most this many people hear about one save's new mentions. */
const MAX_MENTIONS = 20;

/**
 * Tells people newly mentioned in a page, if they can see it: the page's title is the snippet.
 * Someone mentioned before this save, the author, or anyone who can't open the page hears nothing.
 */
async function notifyMentions(
	workspace: Workspace,
	actorId: string,
	note: { id: string; title: string | null },
	before: Set<string>,
	after: Set<string>,
) {
	const added = [...after]
		.filter((id) => !before.has(id) && id !== actorId)
		.slice(0, MAX_MENTIONS);
	const people: string[] = [];
	for (const userId of added) {
		const [theirs] = await findWorkspaces(userId, workspace.slug);
		if (!theirs) continue;
		const [seen] = await db
			.select({ id: tables.note.id })
			.from(tables.note)
			.where(and(eq(tables.note.id, note.id), visible(theirs)));
		if (seen) people.push(userId);
	}
	await notify(
		db,
		people.map((user_id) => ({
			user_id,
			workspace_id: workspace.id,
			actor_id: actorId,
			type: "mention",
			text: "mentioned you in",
			snippet: note.title?.trim() || "Untitled page",
		})),
	);
}

/** Pages the viewer can see: members see unlinked pages, everyone sees their projects' pages. */
export function visible(workspace: Workspace) {
	const scope = projectScope(workspace, tables.note.project_id);
	return and(
		eq(tables.note.workspace_id, workspace.id),
		isNull(tables.note.deleted_at),
		or(
			eq(tables.note.private, false),
			eq(tables.note.created_by, workspace.memberId ?? ""),
		),
		scope &&
			or(
				can(workspace.role, "workspaceContent", workspace.settings)
					? isNull(tables.note.project_id)
					: undefined,
				scope,
			),
	);
}

/**
 * Copies a page's sharing down to the pages inside it. A project applies to all of them;
 * privacy only to the actor's own pages, so nobody can expose or hide someone else's page.
 * Leaves updated_at alone, so people editing those pages don't hit a false conflict.
 */
async function applySharing(
	tx: Tx,
	ids: string[],
	actorMemberId: string | undefined,
	share: Share,
) {
	if (!ids.length) return;
	const keep = { updated_at: sql`${tables.note.updated_at}` };
	if (share.project_id !== undefined)
		await tx
			.update(tables.note)
			.set({ project_id: share.project_id, ...keep })
			.where(inArray(tables.note.id, ids));
	if (share.private !== undefined)
		await tx
			.update(tables.note)
			.set({ private: share.private, ...keep })
			.where(
				and(
					inArray(tables.note.id, ids),
					eq(tables.note.created_by, actorMemberId ?? ""),
				),
			);
}

const noteShape = (
	n: NoteMeta,
	right: ProjectRight | null,
	viewer: { memberId?: string },
	isFavorite = false,
) => ({
	id: n.id,
	parentId: n.parent_id,
	sortOrder: n.sort_order,
	icon: n.icon,
	cover: n.cover,
	coverY: n.cover_y,
	title: n.title,
	projectId: n.project_id,
	excerpt: (n.content ?? "").replace(/\s+/g, " ").slice(0, 160),
	createdBy: n.created_by,
	updatedBy: n.updated_by,
	createdAt: n.created_at.toISOString(),
	updatedAt: n.updated_at.toISOString(),
	canEdit: hasRight(right, "edit"),
	canComment: hasRight(right, "comment"),
	canDelete: hasRight(right, "full"),
	isPrivate: n.private,
	isFavorite,
	isAuthor: n.created_by === viewer.memberId,
});

/** Ids of the pages (or other things, by type) the user starred in this workspace. */
export async function starred(
	userId: string,
	workspaceId: string,
	type: "note" | "bookmark" = "note",
) {
	const rows = await db
		.select({ id: tables.favorite.entity_id })
		.from(tables.favorite)
		.where(
			and(
				eq(tables.favorite.user_id, userId),
				eq(tables.favorite.workspace_id, workspaceId),
				eq(tables.favorite.entity_type, type),
			),
		);
	return new Set(rows.map((r) => r.id));
}

/** A project the viewer may edit in, for linking a page (or a bookmark collection) to it. */
export async function checkProject(workspace: Workspace, projectId: string) {
	const [project] = await db
		.select()
		.from(tables.project)
		.where(
			and(
				eq(tables.project.id, projectId),
				eq(tables.project.workspace_id, workspace.id),
				isNull(tables.project.deleted_at),
			),
		);
	if (!project) badInput("Project not found");
	if (!hasRight(await viewerRight(workspace, project), "edit")) forbidden();
}

async function lastSibling(workspaceId: string, parentId: string | null) {
	const [row] = await db
		.select({ max: sql<number>`coalesce(max(${tables.note.sort_order}), 0)` })
		.from(tables.note)
		.where(
			and(
				eq(tables.note.workspace_id, workspaceId),
				parentId
					? eq(tables.note.parent_id, parentId)
					: isNull(tables.note.parent_id),
				isNull(tables.note.deleted_at),
			),
		);
	return Number(row?.max ?? 0);
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Share = { project_id?: string | null; private?: boolean };

/** Ids of a page and every live page under it. */
async function subtree(id: string, q: typeof db | Tx = db) {
	const result = await q.execute<{ id: string }>(sql`
		with recursive t as (
			select id from ${tables.note} where id = ${id}
			union
			select n.id from ${tables.note} n join t on n.parent_id = t.id
			where n.deleted_at is null
		)
		select id from t
	`);
	return [...result].map((r) => r.id);
}

async function oneNote(id: string, workspace: Workspace, userId: string) {
	const [note] = await db
		.select()
		.from(tables.note)
		.where(eq(tables.note.id, id));
	if (!note) badInput("Note not found");
	const stars = await starred(userId, workspace.id);
	return noteShape(
		note,
		await noteRight(workspace, note),
		workspace,
		stars.has(id),
	);
}

/** Guests may only add top-level pages inside a project they can edit. */
function canOwnTopLevel(workspace: Workspace, projectId: string | null) {
	if (
		!projectId &&
		!can(workspace.role, "workspaceContent", workspace.settings)
	)
		forbidden();
}

export const notesResolvers = {
	Note: {
		doc: async (n: { id: string; doc?: unknown }) => {
			if (n.doc !== undefined) return n.doc;
			const [row] = await db
				.select({ doc: tables.note.doc })
				.from(tables.note)
				.where(eq(tables.note.id, n.id));
			return row?.doc ?? null;
		},
		comments: async (n: { id: string }, _: unknown, ctx: GraphQLContext) =>
			shape(
				await commentRows(
					and(
						eq(tables.comment.entity_type, "note"),
						eq(tables.comment.entity_id, n.id),
						isNull(tables.comment.deleted_at),
					),
				),
				requireUser(ctx).id,
			),
	},
	Query: {
		expandMapLink: async (
			_: unknown,
			args: { url: string },
			ctx: GraphQLContext,
		) => {
			requireUser(ctx);
			if (!isShortMapLink(args.url))
				badInput("That isn't a Google Maps short link");
			// follows only Google's own redirects, so this can't be used to fetch other sites
			let link = args.url.trim();
			for (let hop = 0; hop < 5; hop++) {
				const res = await fetch(link, {
					redirect: "manual",
					signal: AbortSignal.timeout(5000),
				}).catch(() => null);
				const next = res?.headers.get("location");
				if (!next) break;
				const url = new URL(next, link);
				if (
					url.protocol !== "https:" ||
					!/(^|\.)(google\.com|goo\.gl)$/.test(url.hostname)
				)
					break;
				link = url.href;
				if (/^(www\.|maps\.)?google\.com$/.test(url.hostname)) return link;
			}
			badInput(
				"Couldn't open that map link. Try the full link from your browser bar.",
			);
		},
		noteEmbed: async (
			_: unknown,
			args: { slug: string; kind: string; id: string },
			ctx: GraphQLContext,
		) => {
			const { workspace } = await workspaceOf(ctx, args.slug);
			return findEmbed(workspace, args.slug, args.kind, args.id);
		},
		notes: async (_: unknown, args: { slug: string }, ctx: GraphQLContext) => {
			const { user, workspace } = await workspaceOf(ctx, args.slug);
			const stars = await starred(user.id, workspace.id);
			// the sidebar needs titles and a short preview, never whole documents
			const { doc: _doc, ...meta } = getTableColumns(tables.note);
			const rows = await db
				.select({
					...meta,
					content: sql<string | null>`left(${tables.note.content}, 200)`,
				})
				.from(tables.note)
				.where(visible(workspace))
				.orderBy(asc(tables.note.sort_order), desc(tables.note.created_at));
			// linked pages take their project's right: one lookup per project, not per page
			const projectIds = [
				...new Set(rows.flatMap((r) => (r.project_id ? [r.project_id] : []))),
			];
			const projects = projectIds.length
				? await db
						.select()
						.from(tables.project)
						.where(
							and(
								inArray(tables.project.id, projectIds),
								isNull(tables.project.deleted_at),
							),
						)
				: [];
			const admin = can(
				workspace.role,
				"manageAllProjects",
				workspace.settings,
			);
			const rights = new Map(
				await Promise.all(
					projects.map(
						async (p) => [p.id, await viewerRight(workspace, p)] as const,
					),
				),
			);
			return rows.flatMap((n) => {
				const right = !n.project_id
					? openRight(workspace, n.created_by)
					: rights.has(n.project_id)
						? (rights.get(n.project_id) ?? null)
						: admin // its project was deleted
							? "full"
							: null;
				return right ? [noteShape(n, right, workspace, stars.has(n.id))] : [];
			});
		},
		note: async (
			_: unknown,
			args: { slug: string; id: string },
			ctx: GraphQLContext,
		) => {
			const { user, workspace, note, right } = await requireNote(
				ctx,
				args.slug,
				args.id,
			);
			const stars = await starred(user.id, workspace.id);
			return {
				...noteShape(note, right, workspace, stars.has(note.id)),
				doc: note.doc,
			};
		},
	},
	Mutation: {
		createNote: async (
			_: unknown,
			args: {
				slug: string;
				input: {
					parentId?: string | null;
					title?: string | null;
					icon?: string | null;
					projectId?: string | null;
				};
			},
			ctx: GraphQLContext,
		) => {
			const { input } = args;
			const title = parse(TITLE, input.title ?? "");
			const icon = parse(ICON, input.icon ?? null);
			const parentId = input.parentId ?? null;
			let projectId = input.projectId ?? null;
			let isPrivate = false;
			const { user } = await workspaceOf(ctx, args.slug);
			let workspace: Workspace;
			if (parentId) {
				// a sub-page lives under its parent's sharing
				const parent = await requireNote(ctx, args.slug, parentId, "edit");
				workspace = parent.workspace;
				projectId = parent.note.project_id;
				isPrivate = parent.note.private;
			} else {
				workspace = (await workspaceOf(ctx, args.slug)).workspace;
				if (projectId) await checkProject(workspace, projectId);
				canOwnTopLevel(workspace, projectId);
			}
			const [row] = await db
				.insert(tables.note)
				.values({
					workspace_id: workspace.id,
					parent_id: parentId,
					project_id: projectId,
					private: isPrivate,
					title,
					icon,
					sort_order: (await lastSibling(workspace.id, parentId)) + 1,
					created_by: workspace.memberId ?? "",
					updated_by: workspace.memberId ?? null,
				})
				.returning({ id: tables.note.id });
			if (!row) throw createError("Note insert returned nothing");
			return oneNote(row.id, workspace, user.id);
		},

		updateNote: async (
			_: unknown,
			args: {
				slug: string;
				id: string;
				patch: {
					title?: string | null;
					icon?: string | null;
					doc?: unknown;
					projectId?: string | null;
					isPrivate?: boolean | null;
					cover?: string | null;
					coverY?: number | null;
				};
				baseUpdatedAt?: string | null;
			},
			ctx: GraphQLContext,
		) => {
			const { user, workspace, note, right } = await requireNote(
				ctx,
				args.slug,
				args.id,
				"edit",
			);
			const { patch } = args;
			// only content edits count as editing; sharing changes keep the version as it is
			const edits = [
				patch.title,
				patch.icon,
				patch.doc,
				patch.cover,
				patch.coverY,
			].some((v) => v !== undefined);
			const set: PgUpdateSetSource<typeof tables.note> = edits
				? { updated_by: workspace.memberId ?? null }
				: { updated_at: sql`${tables.note.updated_at}` };
			if (patch.title != null) set.title = parse(TITLE, patch.title);
			if (patch.icon !== undefined) set.icon = parse(ICON, patch.icon);
			if (patch.cover !== undefined) {
				// a gallery colour or gradient, or an https image (an upload or a link)
				if (patch.cover !== null && !isCover(patch.cover))
					badInput("That cover can't be used");
				set.cover = patch.cover;
			}
			if (patch.coverY != null)
				set.cover_y = Math.round(Math.min(100, Math.max(0, patch.coverY)));
			if (patch.doc !== undefined) {
				let checked: ReturnType<typeof checkDoc>;
				try {
					checked = checkDoc(patch.doc);
				} catch (error) {
					badInput((error as Error).message);
				}
				set.doc = checked.doc;
				set.content = checked.text;
			}
			// sharing (project, privacy) applies to the page and the pages inside it
			const share: Share = {};
			if (
				patch.projectId !== undefined &&
				patch.projectId !== note.project_id
			) {
				if (note.parent_id)
					badInput("Sub-pages follow their parent page's project");
				// moving pages between projects changes who can see them
				if (right !== "full") forbidden();
				if (patch.projectId) await checkProject(workspace, patch.projectId);
				canOwnTopLevel(workspace, patch.projectId);
				share.project_id = patch.projectId;
			}
			if (patch.isPrivate != null && patch.isPrivate !== note.private) {
				if (note.created_by !== workspace.memberId) forbidden();
				share.private = patch.isPrivate;
			}
			const below =
				share.project_id !== undefined || share.private !== undefined
					? await subtree(note.id)
					: [];
			await db.transaction(async (tx) => {
				const saved = await tx
					.update(tables.note)
					.set(set)
					.where(
						and(
							eq(tables.note.id, note.id),
							// someone saved since this editor loaded the page: don't overwrite it
							args.baseUpdatedAt
								? eq(tables.note.updated_at, new Date(args.baseUpdatedAt))
								: undefined,
						),
					)
					.returning({ id: tables.note.id });
				if (!saved.length)
					throw new GraphQLError("Someone else changed this note", {
						extensions: { code: "CONFLICT" },
					});
				await applySharing(tx, below, workspace.memberId, share);
			});
			if (set.doc)
				await notifyMentions(
					workspace,
					user.id,
					{
						id: note.id,
						title: (set.title as string | undefined) ?? note.title,
					},
					mentionedIds(note.doc),
					mentionedIds(set.doc),
				);
			return oneNote(note.id, workspace, user.id);
		},

		moveNote: async (
			_: unknown,
			args: {
				slug: string;
				id: string;
				parentId?: string | null;
				sortOrder: number;
			},
			ctx: GraphQLContext,
		) => {
			const { user, workspace, note, right } = await requireNote(
				ctx,
				args.slug,
				args.id,
				"edit",
			);
			if (!Number.isFinite(args.sortOrder)) badInput("Bad position");
			const parentId = args.parentId ?? null;
			const ids = await subtree(note.id);
			let projectId = note.project_id;
			let isPrivate = note.private;
			if (parentId) {
				if (ids.includes(parentId)) badInput("A page can't go inside itself");
				const parent = await requireNote(ctx, args.slug, parentId, "edit");
				projectId = parent.note.project_id;
				isPrivate = parent.note.private;
			} else canOwnTopLevel(workspace, projectId);
			// moving into another project changes who can see the pages
			if (projectId !== note.project_id && right !== "full") forbidden();
			await db.transaction(async (tx) => {
				// re-check inside the write, one move per workspace at a time: two moves at once
				// (A under B, B under A) would each pass and make a loop that hides both pages
				await tx.execute(
					sql`select pg_advisory_xact_lock(hashtext(${`notes:${workspace.id}`}))`,
				);
				if (parentId && (await subtree(note.id, tx)).includes(parentId))
					badInput("A page can't go inside itself");
				await tx
					.update(tables.note)
					.set({
						parent_id: parentId,
						sort_order: args.sortOrder,
						// moving isn't editing: open editors keep saving without a conflict
						updated_at: sql`${tables.note.updated_at}`,
					})
					.where(eq(tables.note.id, note.id));
				// moved pages take their new parent's sharing
				await applySharing(tx, ids, workspace.memberId, {
					...(projectId !== note.project_id && { project_id: projectId }),
					...(isPrivate !== note.private && { private: isPrivate }),
				});
			});
			return oneNote(note.id, workspace, user.id);
		},

		duplicateNote: async (
			_: unknown,
			args: { slug: string; id: string },
			ctx: GraphQLContext,
		) => {
			const { user, workspace, note } = await requireNote(
				ctx,
				args.slug,
				args.id,
			);
			if (note.parent_id)
				await requireNote(ctx, args.slug, note.parent_id, "edit");
			else {
				if (note.project_id) await checkProject(workspace, note.project_id);
				canOwnTopLevel(workspace, note.project_id);
			}
			const [row] = await db
				.insert(tables.note)
				.values({
					workspace_id: workspace.id,
					parent_id: note.parent_id,
					project_id: note.project_id,
					private: note.private,
					title: `${note.title || "Untitled"} (copy)`.slice(0, 200),
					icon: note.icon,
					doc: note.doc,
					content: note.content,
					// just after the original
					sort_order: note.sort_order + 0.5,
					created_by: workspace.memberId ?? "",
					updated_by: workspace.memberId ?? null,
				})
				.returning({ id: tables.note.id });
			if (!row) throw createError("Note insert returned nothing");
			return oneNote(row.id, workspace, user.id);
		},

		deleteNote: async (
			_: unknown,
			args: { slug: string; id: string },
			ctx: GraphQLContext,
		) => {
			const { note } = await requireNote(ctx, args.slug, args.id, "full");
			await db
				.update(tables.note)
				.set({ deleted_at: new Date() })
				.where(inArray(tables.note.id, await subtree(note.id)));
			return true;
		},

		addNoteComment: async (
			_: unknown,
			args: {
				slug: string;
				noteId: string;
				text: string;
				quote?: string | null;
				parentId?: string | null;
			},
			ctx: GraphQLContext,
		) => {
			const text = args.text.trim();
			if (!text) badInput("Write a comment first");
			if (text.length > 10_000)
				badInput("Keep comments under 10,000 characters");
			const { user, workspace, note } = await requireNote(
				ctx,
				args.slug,
				args.noteId,
				"comment",
			);
			if (args.parentId) {
				const [parent] = await db
					.select({ entityId: tables.comment.entity_id })
					.from(tables.comment)
					.where(
						and(
							eq(tables.comment.id, args.parentId),
							eq(tables.comment.entity_type, "note"),
							isNull(tables.comment.deleted_at),
						),
					);
				if (parent?.entityId !== note.id) badInput("Comment not found");
			}
			const quote = args.quote?.trim().slice(0, 500);
			const [row] = await db
				.insert(tables.comment)
				.values({
					entity_type: "note",
					entity_id: note.id,
					author_id: workspace.memberId ?? "",
					content: text,
					parent_id: args.parentId ?? null,
					anchor: quote ? { quote } : null,
				})
				.returning({ id: tables.comment.id });
			if (!row) throw createError("Comment insert returned nothing");
			return oneComment(row.id, user.id);
		},

		noteCoverUpload: async (
			_: unknown,
			args: { slug: string; id: string; file?: boolean | null },
			ctx: GraphQLContext,
		) => {
			const { note } = await requireNote(ctx, args.slug, args.id, "edit");
			const { cloud, key, secret } = cloudinary();
			// Cloudinary sorts any file into image, video (audio too) or raw by itself
			const kind = args.file ? "auto" : "image";
			const params = {
				folder: coverFolder(note.id),
				public_id: generateNanoId().toLowerCase(),
				timestamp: Math.floor(Date.now() / 1000),
			};
			return {
				url: `https://api.cloudinary.com/v1_1/${cloud}/${kind}/upload`,
				apiKey: key,
				timestamp: params.timestamp,
				signature: signCloudinary(params, secret),
				publicId: params.public_id,
				folder: params.folder,
			};
		},

		toggleNoteFavorite: async (
			_: unknown,
			args: { slug: string; id: string },
			ctx: GraphQLContext,
		) => {
			const { user, workspace, note } = await requireNote(
				ctx,
				args.slug,
				args.id,
			);
			const where = and(
				eq(tables.favorite.user_id, user.id),
				eq(tables.favorite.entity_type, "note"),
				eq(tables.favorite.entity_id, note.id),
			);
			const [existing] = await db
				.select({ id: tables.favorite.id })
				.from(tables.favorite)
				.where(where);
			if (existing) {
				await db.delete(tables.favorite).where(where);
				return false;
			}
			await db
				.insert(tables.favorite)
				.values({
					user_id: user.id,
					workspace_id: workspace.id,
					entity_type: "note",
					entity_id: note.id,
				})
				// a double click: the first insert won, which is the same result
				.onConflictDoNothing();
			return true;
		},

		resolveNoteComment: async (
			_: unknown,
			args: { slug: string; id: string; resolved: boolean },
			ctx: GraphQLContext,
		) => {
			const user = requireUser(ctx);
			const [comment] = await db
				.select()
				.from(tables.comment)
				.where(
					and(
						eq(tables.comment.id, args.id),
						eq(tables.comment.entity_type, "note"),
						isNull(tables.comment.deleted_at),
					),
				);
			if (!comment) badInput("Comment not found");
			const { workspace, right } = await requireNote(
				ctx,
				args.slug,
				comment.entity_id,
				"comment",
			);
			// your own comment, or anyone's with full access to the page
			if (comment.author_id !== workspace.memberId && !hasRight(right, "full"))
				forbidden();
			await db
				.update(tables.comment)
				.set({ resolved_at: args.resolved ? new Date() : null })
				.where(eq(tables.comment.id, comment.id));
			return oneComment(comment.id, user.id);
		},
	},
};
