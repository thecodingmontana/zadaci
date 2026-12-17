import { createHash } from "node:crypto";
import { GraphQLError } from "graphql";
import { and, desc, eq, getTableColumns, sql } from "drizzle-orm";
import { db, tables } from "@zadaci/db";
import {
	disconnectInvloo,
	invlooAccount,
	invlooReady,
	invlooTool,
	invoiceLines,
	lineTotal,
	projectTime,
} from "../lib/invloo.server";
import { requireProject } from "./projects.server";
import { badInput, type GraphQLContext, requireUser } from "./schema.server";

// Invloo, the invoicing app: your connected account, and draft invoices made from a project's
// tracked time. Invloo checks your Invloo role on every call; Zadaci checks yours here.

export const invlooTypeDefs = /* GraphQL */ `
	"your Invloo account, connected in Settings → Connected apps"
	type InvlooAccount {
		"null when Invloo didn't say"
		email: String
		"Invloo turned down the saved sign-in: connect it again"
		needsReconnect: Boolean!
	}

	type InvlooWorkspace {
		slug: String!
		name: String!
		"its usual currency, e.g. KES; the invoice starts with it"
		currency: String
	}

	type InvlooContact {
		id: ID!
		name: String!
	}

	"one line of a draft invoice: hours × rate, money in minor units (cents)"
	type InvoiceLine {
		description: String!
		quantity: Float!
		unitPriceMinor: Int!
		"quantity × unitPriceMinor rounded to a whole minor unit, as Invloo rounds it"
		totalMinor: Int!
	}

	"a draft invoice made in Invloo from the project's tracked time"
	type ProjectInvoice {
		id: ID!
		workspace: String!
		invoiceId: String!
		link: String!
		createdAt: String!
		"draft, sent, paid or overdue, from Invloo as you; null when you can't see it there"
		status: String
		"its number in Invloo, e.g. INV-0012; null like status"
		number: String
		"the tracked hours that went into it"
		hours: Float!
	}

	extend type Query {
		"true when Connect Invloo is turned on on this server"
		invlooReady: Boolean!
		invlooAccount: InvlooAccount
		invlooWorkspaces: [InvlooWorkspace!]!
		invlooContacts(workspace: String!, query: String): [InvlooContact!]!
		"the lines a draft invoice would get from time not yet in a draft: by 'task' or 'person', at rateMinor per hour"
		invoicePreview(
			slug: String!
			projectId: ID!
			by: String!
			rateMinor: Int!
		): [InvoiceLine!]!
	}

	extend type Mutation {
		"forget your Invloo account here and revoke Zadaci at Invloo"
		disconnectInvloo: Boolean!
		"a draft invoice in Invloo from the project's tracked time, linked on the project. Invloo sends it, never Zadaci"
		createInvlooInvoice(
			slug: String!
			projectId: ID!
			workspace: String!
			contactId: ID!
			currency: String!
			by: String!
			rateMinor: Int!
		): ProjectInvoice!
	}

	extend type Project {
		invlooInvoices: [ProjectInvoice!]!
	}
`;

/** A live Invloo token for the signed-in person, or a clear error. */
async function token(ctx: GraphQLContext) {
	if (!invlooReady()) badInput("Invloo isn't turned on here");
	const account = await invlooAccount(requireUser(ctx).id);
	if (!account?.token)
		throw new GraphQLError("Connect Invloo in Settings → Connected apps", {
			extensions: { code: "FORBIDDEN" },
		});
	return account.token;
}

const by = (value: string) =>
	value === "task" || value === "person"
		? value
		: badInput("by is task or person");

function rate(value: number) {
	// a whole number of minor units an hour, and nothing silly
	if (!Number.isInteger(value) || value <= 0 || value > 100_000_000)
		badInput("The rate must be a whole number of cents above 0");
	return value;
}

type Invoice = { number?: string; status?: string };

export const invlooResolvers = {
	Query: {
		invlooReady: (_: unknown, __: unknown, ctx: GraphQLContext) => {
			requireUser(ctx);
			return invlooReady();
		},
		invlooAccount: async (_: unknown, __: unknown, ctx: GraphQLContext) => {
			if (!invlooReady()) return null;
			const account = await invlooAccount(requireUser(ctx).id);
			return account
				? { email: account.email, needsReconnect: !account.token }
				: null;
		},
		invlooWorkspaces: async (_: unknown, __: unknown, ctx: GraphQLContext) =>
			invlooTool<{ slug: string; name: string; currency?: string }[]>(
				await token(ctx),
				"listWorkspaces",
				{},
			),
		invlooContacts: async (
			_: unknown,
			args: { workspace: string; query?: string | null },
			ctx: GraphQLContext,
		) =>
			invlooTool<{ id: string; name: string }[]>(
				await token(ctx),
				"listContacts",
				{
					workspace: args.workspace,
					...(args.query?.trim() && { query: args.query.trim() }),
				},
			),
		invoicePreview: async (
			_: unknown,
			args: { slug: string; projectId: string; by: string; rateMinor: number },
			ctx: GraphQLContext,
		) => {
			const { project } = await requireProject(ctx, args.slug, args.projectId, {
				right: "edit",
			});
			const { rows } = await projectTime(project.id, by(args.by));
			return invoiceLines(rows, rate(args.rateMinor));
		},
	},
	Mutation: {
		disconnectInvloo: async (_: unknown, __: unknown, ctx: GraphQLContext) => {
			await disconnectInvloo(requireUser(ctx).id);
			return true;
		},
		createInvlooInvoice: async (
			_: unknown,
			args: {
				slug: string;
				projectId: string;
				workspace: string;
				contactId: string;
				currency: string;
				by: string;
				rateMinor: number;
			},
			ctx: GraphQLContext,
		) => {
			const { user, project } = await requireProject(
				ctx,
				args.slug,
				args.projectId,
				{ right: "edit" },
			);
			const currency = args.currency.trim().toUpperCase();
			if (!/^[A-Z]{3}$/.test(currency)) badInput("Pick a currency like KES");
			// worked out here from the tracked time, never taken from the browser
			const time = await projectTime(project.id, by(args.by));
			const lines = invoiceLines(time.rows, rate(args.rateMinor));
			if (!lines.length)
				badInput("No tracked time left to bill: it's all in a draft already");
			// the same unbilled time gives the same key, so a double click or a retry gets the
			// draft Invloo already made instead of a second one
			const ids = time.entries.map((t) => t.id).sort();
			const idempotencyKey = createHash("sha256")
				.update(`${project.id}:${ids.join(",")}`)
				.digest("hex");
			const draft = await invlooTool<{ id: string; link: string }>(
				await token(ctx),
				"createDraftInvoice",
				{
					workspace: args.workspace,
					contactId: args.contactId,
					currency,
					lines,
					idempotencyKey,
				},
			);
			if (!draft?.id || !/^https?:\/\//.test(draft.link ?? ""))
				throw new GraphQLError("Invloo didn't return the draft", {
					extensions: { code: "BAD_GATEWAY" },
				});
			return db.transaction(async (tx) => {
				const inv = tables.project_invoice;
				await tx
					.insert(inv)
					.values({
						project_id: project.id,
						workspace: args.workspace,
						invoice_id: draft.id,
						link: draft.link,
						created_by: user.id,
					})
					.onConflictDoNothing();
				const [row] = await tx
					.select()
					.from(inv)
					.where(
						and(eq(inv.project_id, project.id), eq(inv.invoice_id, draft.id)),
					);
				// an entry another click already recorded stays on that draft
				await tx
					.insert(tables.project_invoice_entry)
					.values(
						time.entries.map((t) => ({
							time_entry_id: t.id,
							invoice_id: row.id,
							seconds: t.seconds,
						})),
					)
					.onConflictDoNothing();
				return {
					...row,
					seconds: time.entries.reduce((n, t) => n + t.seconds, 0),
				};
			});
		},
	},
	InvoiceLine: { totalMinor: lineTotal },
	Project: {
		invlooInvoices: (p: { id: string }) => {
			const inv = tables.project_invoice;
			const entry = tables.project_invoice_entry;
			return db
				.select({
					...getTableColumns(inv),
					seconds: sql<number>`coalesce(sum(${entry.seconds}), 0)::int`,
				})
				.from(inv)
				.leftJoin(entry, eq(entry.invoice_id, inv.id))
				.where(eq(inv.project_id, p.id))
				.groupBy(inv.id)
				.orderBy(desc(inv.created_at));
		},
	},
	ProjectInvoice: {
		invoiceId: (r: { invoice_id: string }) => r.invoice_id,
		createdAt: (r: { created_at: Date }) => r.created_at.toISOString(),
		hours: (r: { seconds?: number }) => Math.round((r.seconds ?? 0) / 36) / 100,
		// one call to Invloo per invoice, shared by status and number
		status: async (r: Row, _: unknown, ctx: GraphQLContext) =>
			(await invoice(r, ctx))?.status ?? null,
		number: async (r: Row, _: unknown, ctx: GraphQLContext) =>
			(await invoice(r, ctx))?.number ?? null,
	},
};

type Row = {
	workspace: string;
	invoice_id: string;
	seen?: Promise<Invoice | null>;
};

/** The invoice from Invloo as the viewer, or null when they can't see it there. */
function invoice(r: Row, ctx: GraphQLContext) {
	r.seen ??= (async () => {
		if (!invlooReady()) return null;
		const account = await invlooAccount(requireUser(ctx).id);
		if (!account?.token) return null;
		return invlooTool<Invoice>(account.token, "getInvoice", {
			workspace: r.workspace,
			invoiceId: r.invoice_id,
		}).catch(() => null);
	})();
	return r.seen;
}
