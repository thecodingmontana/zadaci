import {
	index,
	bigint,
	integer,
	text,
	timestamp,
	uniqueIndex,
	varchar,
} from "drizzle-orm/pg-core";
import { project, time_entry } from "./project";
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

/** How a project is billed through Invloo, set once in its Billing settings by an editor.
 *  Drafts are made as whoever clicks Create draft, with their own Invloo account and role. */
export const project_billing = pgTable("project_billing", {
	project_id: varchar("project_id", { length: 16 })
		.primaryKey()
		.references(() => project.id, { onDelete: "cascade" }),
	/** the Invloo workspace slug and the client (an Invloo contact) */
	workspace: text("workspace").notNull(),
	contact_id: text("contact_id").notNull(),
	/** the contact's name when it was picked, to show without asking Invloo */
	contact_name: text("contact_name").notNull(),
	currency: varchar("currency", { length: 3 }).notNull(),
	/** hourly for now; fixed price, milestones and per task come next */
	method: text("method").notNull().default("hourly"),
	/** hourly rate in minor units */
	rate_minor: integer("rate_minor"),
	updated_at: when("updated_at").notNull().defaultNow(),
});

/** A draft invoice made in Invloo from a project, linked on the project. */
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
		/** what it billed, so "Already invoiced on this project" needs no call to Invloo */
		// bigint: KES 21.5M (2^31 cents) is one large project, not a ceiling
		total_minor: bigint("total_minor", { mode: "number" }).notNull(),
		currency: varchar("currency", { length: 3 }).notNull(),
		created_by: varchar("created_by", { length: 16 }).references(
			() => user.id,
			{ onDelete: "set null" },
		),
		created_at: when("created_at").notNull().defaultNow(),
	},
	(table) => [
		index("project_invoice_project_idx").on(table.project_id),
		// a retried create (same idempotency key) gets the same draft back: record it once
		uniqueIndex("project_invoice_draft_idx").on(
			table.project_id,
			table.invoice_id,
		),
	],
);

/** Which tracked time went into which draft. The key on time_entry_id bills each entry once. */
export const project_invoice_entry = pgTable(
	"project_invoice_entry",
	{
		time_entry_id: varchar("time_entry_id", { length: 16 })
			.primaryKey()
			.references(() => time_entry.id, { onDelete: "cascade" }),
		invoice_id: varchar("invoice_id", { length: 16 })
			.notNull()
			.references(() => project_invoice.id, { onDelete: "cascade" }),
		/** the entry's length when billed, so later edits don't change the invoice's hours */
		seconds: integer("seconds").notNull(),
	},
	(table) => [index("project_invoice_entry_invoice_idx").on(table.invoice_id)],
);

/**
 * An invoice in Invloo linked to a project, and to some of its tasks: Invloo sends it over MCP
 * (linkInvoice) when an invoice is made from the work, and the project and tasks show
 * "Invoiced: INV-0012". Sending the same invoice (its url) again updates the link.
 */
export const invoice_link = pgTable(
	"invoice_link",
	{
		id: varchar("id", { length: 16 })
			.primaryKey()
			.$defaultFn(() => generateNanoId()),
		project_id: varchar("project_id", { length: 16 })
			.notNull()
			.references(() => project.id, { onDelete: "cascade" }),
		/** the invoice's page in Invloo, and what identifies it */
		url: text("url").notNull(),
		number: text("number").notNull(),
		status: text("status").notNull(),
		total_minor: bigint("total_minor", { mode: "number" }).notNull(),
		currency: varchar("currency", { length: 3 }).notNull(),
		/** the project's tasks it covers; empty when it's for the project as a whole */
		task_ids: varchar("task_ids", { length: 16 }).array().notNull().default([]),
		linked_by: varchar("linked_by", { length: 16 }).references(() => user.id, {
			onDelete: "set null",
		}),
		created_at: when("created_at").notNull().defaultNow(),
		updated_at: when("updated_at").notNull().defaultNow(),
	},
	(table) => [
		uniqueIndex("invoice_link_url_idx").on(table.project_id, table.url),
	],
);
