import { sql } from "drizzle-orm";
import {
	type AnyPgColumn,
	index,
	jsonb,
	text,
	timestamp,
	uniqueIndex,
	varchar,
} from "drizzle-orm/pg-core";
import { USER_ROLE, user_role_enum } from "./enums";
import { project } from "./project";
import { team } from "./team";
import { user } from "./user";
import { generateNanoId, pgTable, syncable } from "./utils";

export const workspace = pgTable(
	"workspace",
	{
		id: varchar("id", { length: 16 })
			.primaryKey()
			.$defaultFn(() => generateNanoId()),
		name: varchar("name", { length: 255 }).notNull(),
		slug: varchar("slug", { length: 48 }).notNull().unique(),
		image_url: text("image_url"),
		invite_code: text("invite_code").notNull().unique(),
		/** what it's used for: use-case ids, comma-separated */
		use_case: varchar("use_case", { length: 80 }),
		team_size: varchar("team_size", { length: 10 }),
		default_view: varchar("default_view", { length: 10 })
			.notNull()
			.default("board"),
		color: varchar("color", { length: 20 }),
		// workspace-wide switches, validated in the GraphQL layer
		settings: jsonb("settings")
			.$type<Record<string, unknown>>()
			.notNull()
			.default({}),
		user_id: varchar("user_id", { length: 16 })
			.notNull()
			.references(() => user.id),
		...syncable,
	},
	(table) => [
		index("workspace_user_id_idx").on(table.user_id),
		index("workspace_name_id_idx").on(table.name, table.id),
	],
);

export const workspace_members = pgTable(
	"workspace_members",
	{
		id: varchar("id", { length: 16 })
			.primaryKey()
			.$defaultFn(() => generateNanoId()),
		role: user_role_enum("role").notNull().default(USER_ROLE.MEMBER),
		user_id: varchar("user_id", { length: 16 })
			.notNull()
			.references(() => user.id),
		workspace_id: varchar("workspace_id", { length: 16 })
			.notNull()
			.references(() => workspace.id, { onDelete: "cascade" }),
		...syncable,
	},
	(table) => [
		index("workspace_members_user_id_idx").on(table.user_id),
		index("workspace_members_workspace_id_idx").on(table.workspace_id),
		// one active membership per person per workspace (removed rows keep deleted_at)
		uniqueIndex("workspace_members_active_idx")
			.on(table.workspace_id, table.user_id)
			.where(sql`${table.deleted_at} is null`),
	],
);

export const workspace_invite_request = pgTable(
	"workspace_invite_request",
	{
		id: varchar("id", { length: 16 })
			.primaryKey()
			.$defaultFn(() => generateNanoId()),
		email: varchar("email", { length: 255 }).notNull(),
		role: user_role_enum("role").notNull().default(USER_ROLE.MEMBER),
		workspace_id: varchar("workspace_id", { length: 16 })
			.notNull()
			.references(() => workspace.id, { onDelete: "cascade" }),
		status: varchar("status", { length: 20 }).notNull().default("PENDING"),
		expires_at: timestamp("expires_at", {
			withTimezone: true,
			mode: "date",
		}).notNull(),
		invited_by: varchar("invited_by", { length: 255 })
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		// the team the person joins, picked in the invite modal
		team_id: varchar("team_id", { length: 16 }).references(
			(): AnyPgColumn => team.id,
			{ onDelete: "set null" },
		),
		// sharing a project with a new email invites them and adds them to it on join
		project_id: varchar("project_id", { length: 16 }).references(
			(): AnyPgColumn => project.id,
			{ onDelete: "set null" },
		),
		project_permission: varchar("project_permission", { length: 20 }),
		...syncable,
	},
	(table) => [
		index("workspace_invite_workspace_id_idx").on(table.workspace_id),
		index("workspace_invite_invited_by_idx").on(table.invited_by),
		index("workspace_invite_team_id_idx").on(table.team_id),
		index("workspace_invite_project_id_idx").on(table.project_id),
	],
);

// A read-only public link to a page or a project board (Share → Public link). Only works while
// the workspace allows public links (settings.permPublic); revoking keeps the row for history.
export const share_link = pgTable(
	"share_link",
	{
		id: varchar("id", { length: 16 })
			.primaryKey()
			.$defaultFn(() => generateNanoId()),
		workspace_id: varchar("workspace_id", { length: 16 })
			.notNull()
			.references(() => workspace.id, { onDelete: "cascade" }),
		// note | project
		entity_type: varchar("entity_type", { length: 16 }).notNull(),
		entity_id: varchar("entity_id", { length: 16 }).notNull(),
		token: varchar("token", { length: 32 }).notNull(),
		created_by: varchar("created_by", { length: 16 }).notNull(),
		revoked_at: timestamp("revoked_at", {
			mode: "date",
			precision: 3,
			withTimezone: true,
		}),
		created_at: timestamp("created_at", {
			mode: "date",
			precision: 3,
			withTimezone: true,
		})
			.defaultNow()
			.notNull(),
	},
	(table) => [
		uniqueIndex("share_link_token_idx").on(table.token),
		index("share_link_entity_idx").on(table.entity_type, table.entity_id),
		index("share_link_workspace_id_idx").on(table.workspace_id),
	],
);
