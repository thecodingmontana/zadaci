import { index, text, timestamp, varchar } from "drizzle-orm/pg-core";
import { project } from "./project";
import { user } from "./user";
import { generateNanoId, pgTable } from "./utils";

// Invloo, the invoicing app: someone connects their Invloo account (Settings → Connected apps)
// and turns a project's tracked time into a draft invoice there. Invloo sends it, never Zadaci.

const when = (name: string) =>
	timestamp(name, { mode: "date", withTimezone: true });

/** Zadaci's own registration with an Invloo server (open client registration), one per issuer. */
export const invloo_client = pgTable("invloo_client", {
	issuer: text("issuer").primaryKey(),
	client_id: text("client_id").notNull(),
	/** sealed like AI keys (keys.server.ts): only ciphertext is stored */
	client_secret: text("client_secret"),
	created_at: when("created_at").notNull().defaultNow(),
});

/** Someone's connected Invloo account. Both tokens are sealed; nothing is kept in plain text. */
export const invloo_account = pgTable("invloo_account", {
	user_id: varchar("user_id", { length: 16 })
		.primaryKey()
		.references(() => user.id, { onDelete: "cascade" }),
	/** who they are in Invloo, shown in Settings; null when Invloo didn't say */
	email: text("email"),
	token: text("token").notNull(),
	refresh_token: text("refresh_token"),
	expires_at: when("expires_at"),
	created_at: when("created_at").notNull().defaultNow(),
});

/** A draft invoice made in Invloo from a project's tracked time, linked on the project. */
export const project_invoice = pgTable(
	"project_invoice",
	{
		id: varchar("id", { length: 16 })
			.primaryKey()
			.$defaultFn(() => generateNanoId()),
		project_id: varchar("project_id", { length: 16 })
			.notNull()
			.references(() => project.id, { onDelete: "cascade" }),
		/** the Invloo workspace slug and invoice id, to read its status back */
		workspace: text("workspace").notNull(),
		invoice_id: text("invoice_id").notNull(),
		link: text("link").notNull(),
		created_by: varchar("created_by", { length: 16 }).references(
			() => user.id,
			{ onDelete: "set null" },
		),
		created_at: when("created_at").notNull().defaultNow(),
	},
	(table) => [index("project_invoice_project_idx").on(table.project_id)],
);
