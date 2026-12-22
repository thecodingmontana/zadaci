import { invlooCurrency } from "@zadaci/shared/lib/money";
import { createHash } from "node:crypto";
import { GraphQLError } from "graphql";
import { and, desc, eq, getTableColumns, sql } from "drizzle-orm";
import { db, tables } from "@zadaci/db";

type Run = Pick<typeof db, "select">;
import {
	audit,
	disconnectInvloo,
	finishInvloo,
	invlooAuthorizeUrl,
	invlooAccount,
	invlooReady,
	invlooTool,
	invoiceLines,
	lineTotal,
	ORIGIN,
	projectTime,
} from "../lib/invloo.server";
import { requireProject } from "./projects.server";
import { badInput, type GraphQLContext, requireUser } from "./schema.server";

// Invloo, the invoicing app. A project is linked once to an Invloo client (Billing); then the
// project offers "Ready to invoice" and an editor makes the draft. Nothing is invoiced or sent on
// its own, and Invloo sends it, never Zadaci. Invloo checks your Invloo role; Zadaci checks yours.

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
		"its usual currency, e.g. KES; a project's billing starts with it"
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
		"quantity × unitPriceMinor rounded to a whole minor unit, as Invloo rounds it. A whole number: Float because a big project passes Int's 2^31"
		totalMinor: Float!
	}

	"how a project is billed: its Invloo workspace and client, currency and hourly rate"
	type ProjectBilling {
		workspace: String!
		contactId: ID!
		contactName: String!
		currency: String!
		"hourly for now"
		method: String!
		rateMinor: Int
	}

	"what the project can bill now, e.g. 13.75 h, KES 41,250"
	type ReadyToInvoice {
		label: String!
		lines: [InvoiceLine!]!
		totalMinor: Float!
		currency: String!
	}

	"a draft invoice made in Invloo from the project"
	type ProjectInvoice {
		id: ID!
		invoiceId: String!
		link: String!
		createdAt: String!
		totalMinor: Float!
		currency: String!
		"the tracked hours that went into it"
		hours: Float!
		"draft, sent, paid or overdue, from Invloo as you; null when you can't see it there"
		status: String
		"its number in Invloo, e.g. INV-0012; null like status"
		number: String
	}

	"a project's billing, for people who can edit it"
	type Billing {
		"null until someone links the project to an Invloo client"
		setup: ProjectBilling
		"null when there's nothing new to bill"
		ready: ReadyToInvoice
		"what drafts from this project already add up to, in the setup's currency"
		alreadyInvoicedMinor: Float!
		invoices: [ProjectInvoice!]!
	}

	"a task's finished tracked time that no invoice has billed yet"
	type UnbilledTask {
		taskId: ID!
		title: String!
		seconds: Int!
	}

	extend type Query {
		"a project's tracked time not on any invoice yet, per task (never per person), for Invloo to bill"
		unbilledTime(
			slug: String!
			projectId: ID!
			taskIds: [ID!]
		): [UnbilledTask!]!
		"true when Connect Invloo is turned on on this server"
		invlooReady: Boolean!
		invlooAccount: InvlooAccount
		invlooWorkspaces: [InvlooWorkspace!]!
		invlooContacts(workspace: String!, query: String): [InvlooContact!]!
		projectBilling(slug: String!, projectId: ID!): Billing!
		"the mobile app's Connect Invloo: Invloo's approval page, which comes back to zadaci://invloo"
		invlooConnectUrl: String!
	}

	extend type Mutation {
		"forget your Invloo account here and revoke Zadaci at Invloo"
		disconnectInvloo: Boolean!
		"the mobile app's half of connecting: the code and state Invloo sent back. 'account', 'cancelled', 'failed' or 'expired'"
		finishInvlooConnect(code: String, state: String!): String!
		"link the project to an Invloo client and set how it's billed"
		setProjectBilling(
			slug: String!
			projectId: ID!
			workspace: String!
			contactId: ID!
			contactName: String!
			currency: String!
			rateMinor: Int!
		): ProjectBilling!
		"record an invoice Invloo made for this project (Invloo calls this when an invoice is linked to the project), so the project shows it. Sent again, it updates the same one"
		linkInvlooInvoice(
			slug: String!
			projectId: ID!
			workspace: String!
			invoiceId: String!
			link: String!
			totalMinor: Float!
			currency: String!
		): ProjectInvoice!
		"take an invoice Invloo linked off the project. Drafts made here from tracked time stay"
		unlinkInvlooInvoice(
			slug: String!
			projectId: ID!
			invoiceId: String!
		): Boolean!
		"a draft invoice in Invloo of what's ready to bill, as you. Invloo sends it, never Zadaci"
		createInvlooInvoice(slug: String!, projectId: ID!): ProjectInvoice!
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

function rate(value: number) {
	// a whole number of minor units an hour, and nothing silly
	if (!Number.isInteger(value) || value <= 0 || value > 100_000_000)
		badInput("The rate must be a whole number of cents above 0");
	return value;
}

const text = (value: string, what: string) => {
	const v = value.trim();
	if (!v || v.length > 200) badInput(`${what} is missing`);
	return v;
};

type Setup = typeof tables.project_billing.$inferSelect;

async function setupOf(projectId: string) {
	const [row] = await db
		.select()
		.from(tables.project_billing)
		.where(eq(tables.project_billing.project_id, projectId));
	return row ?? null;
}

/** The unbilled tracked time as invoice lines at the project's rate, or null when there's none. */
async function readyOf(projectId: string, setup: Setup, run: Run = db) {
	if (!setup.rate_minor) return null;
	const time = await projectTime(projectId, run);
	const made = invoiceLines(time.rows, setup.rate_minor);
	if (!made.length) return null;
	const lines = made.map(({ row: _, ...l }) => l);
	// a task too short to make a line (under 18 s) stays unbilled until it has more time
	const keys = new Set(made.map((l) => l.row.key));
	const hours =
		Math.round(lines.reduce((h, l) => h + l.quantity, 0) * 100) / 100;
	return {
		label: `${hours} h`,
		lines,
		totalMinor: lines.reduce((n, l) => n + lineTotal(l), 0),
		currency: setup.currency,
		entries: time.entries.filter((t) => keys.has(t.key)),
	};
}

type Invoice = { number?: string; status?: string };

export const invlooResolvers = {
	Query: {
		unbilledTime: async (
			_: unknown,
			args: { slug: string; projectId: string; taskIds?: string[] | null },
			ctx: GraphQLContext,
		) => {
			const { project } = await requireProject(ctx, args.slug, args.projectId);
			const only = args.taskIds?.length ? new Set(args.taskIds) : null;
			return (await projectTime(project.id)).rows
				.filter((r) => !only || only.has(r.key))
				.map((r) => ({
					taskId: r.key,
					title: r.label,
					seconds: Math.round(r.seconds),
				}));
		},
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
		invlooConnectUrl: (_: unknown, __: unknown, ctx: GraphQLContext) => {
			const userId = requireUser(ctx).id;
			if (!invlooReady()) badInput("Invloo isn't turned on here");
			return invlooAuthorizeUrl(userId, "/", true);
		},
		projectBilling: async (
			_: unknown,
			args: { slug: string; projectId: string },
			ctx: GraphQLContext,
		) => {
			const { project } = await requireProject(ctx, args.slug, args.projectId, {
				right: "edit",
			});
			const setup = await setupOf(project.id);
			const inv = tables.project_invoice;
			const entry = tables.project_invoice_entry;
			const invoices = await db
				.select({
					...getTableColumns(inv),
					seconds: sql<number>`coalesce(sum(${entry.seconds}), 0)::int`,
				})
				.from(inv)
				.leftJoin(entry, eq(entry.invoice_id, inv.id))
				.where(eq(inv.project_id, project.id))
				.groupBy(inv.id)
				.orderBy(desc(inv.created_at));
			return {
				setup,
				ready: setup && (await readyOf(project.id, setup)),
				alreadyInvoicedMinor: invoices
					.filter((i) => i.currency === setup?.currency)
					.reduce((n, i) => n + i.total_minor, 0),
				invoices,
			};
		},
	},
	Mutation: {
		disconnectInvloo: async (_: unknown, __: unknown, ctx: GraphQLContext) => {
			await disconnectInvloo(requireUser(ctx).id);
			return true;
		},
		finishInvlooConnect: async (
			_: unknown,
			args: { code?: string | null; state: string },
			ctx: GraphQLContext,
		) => {
			const userId = requireUser(ctx).id;
			if (!invlooReady()) badInput("Invloo isn't turned on here");
			return (await finishInvloo(userId, args.code ?? null, args.state)).result;
		},
		setProjectBilling: async (
			_: unknown,
			args: {
				slug: string;
				projectId: string;
				workspace: string;
				contactId: string;
				contactName: string;
				currency: string;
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
			const currency = invlooCurrency(args.currency.trim())?.code;
			if (!currency) badInput("Pick a currency Invloo invoices in, like KES");
			const values = {
				workspace: text(args.workspace, "The Invloo workspace"),
				contact_id: text(args.contactId, "The client"),
				contact_name: text(args.contactName, "The client's name"),
				currency,
				method: "hourly",
				rate_minor: rate(args.rateMinor),
				updated_at: new Date(),
			};
			const [row] = await db
				.insert(tables.project_billing)
				.values({ project_id: project.id, ...values })
				.onConflictDoUpdate({
					target: tables.project_billing.project_id,
					set: values,
				})
				.returning();
			audit("invloo.billing.set", user.id, "success", {
				type: "project",
				id: project.id,
				workspace: values.workspace,
				contactId: values.contact_id,
				currency,
				rateMinor: values.rate_minor,
			});
			return row;
		},
		linkInvlooInvoice: async (
			_: unknown,
			args: {
				slug: string;
				projectId: string;
				workspace: string;
				invoiceId: string;
				link: string;
				totalMinor: number;
				currency: string;
			},
			ctx: GraphQLContext,
		) => {
			const { user, project } = await requireProject(
				ctx,
				args.slug,
				args.projectId,
				{ right: "edit" },
			);
			if (!args.link.startsWith("https://") || args.link.length > 500)
				badInput("The invoice link must be an https address");
			if (!Number.isSafeInteger(args.totalMinor) || args.totalMinor < 0)
				badInput("The total must be a whole number of cents");
			if (!/^[A-Z]{3}$/.test(args.currency))
				badInput("The currency must be a code like KES");
			const values = {
				workspace: text(args.workspace, "The Invloo workspace"),
				link: args.link,
				total_minor: args.totalMinor,
				currency: args.currency,
			};
			const inv = tables.project_invoice;
			const [row] = await db
				.insert(inv)
				.values({
					project_id: project.id,
					invoice_id: text(args.invoiceId, "The invoice"),
					created_by: user.id,
					...values,
				})
				.onConflictDoUpdate({
					target: [inv.project_id, inv.invoice_id],
					set: values,
				})
				.returning();
			audit("invloo.invoice.link", user.id, "success", {
				type: "project",
				id: project.id,
				invoiceId: args.invoiceId,
			});
			return row;
		},
		unlinkInvlooInvoice: async (
			_: unknown,
			args: { slug: string; projectId: string; invoiceId: string },
			ctx: GraphQLContext,
		) => {
			const { user, project } = await requireProject(
				ctx,
				args.slug,
				args.projectId,
				{ right: "edit" },
			);
			const inv = tables.project_invoice;
			const entry = tables.project_invoice_entry;
			// a draft made here holds the time it billed: removing it would bill that time twice
			const gone = await db
				.delete(inv)
				.where(
					and(
						eq(inv.project_id, project.id),
						eq(inv.invoice_id, args.invoiceId),
						sql`not exists (select 1 from ${entry} where ${entry.invoice_id} = ${inv.id})`,
					),
				)
				.returning({ id: inv.id });
			if (gone.length)
				audit("invloo.invoice.unlink", user.id, "success", {
					type: "project",
					id: project.id,
					invoiceId: args.invoiceId,
				});
			return gone.length > 0;
		},
		createInvlooInvoice: async (
			_: unknown,
			args: { slug: string; projectId: string },
			ctx: GraphQLContext,
		) => {
			const { user, project } = await requireProject(
				ctx,
				args.slug,
				args.projectId,
				{ right: "edit" },
			);
			const setup = await setupOf(project.id);
			if (!setup) badInput("Link this project to an Invloo client first");
			const bearer = await token(ctx);
			const target = { type: "project", id: project.id };
			// One draft at a time per project: the lock holds until this transaction ends, so a second
			// click (or a teammate) waits, then finds this draft's time already billed. No entry lands
			// on two drafts.
			// shortcut: if Invloo makes the draft but saving here fails, its time stays unbilled and
			// the retry sends the same key, so Invloo returns that draft; time tracked in between
			// changes the key. Move to a reservation saved before the call if that shows up.
			return db.transaction(async (tx) => {
				await tx.execute(
					sql`select pg_advisory_xact_lock(hashtextextended(${`invloo:${project.id}`}, 0))`,
				);
				// worked out here from the tracked time, never taken from the browser
				const ready = await readyOf(project.id, setup, tx);
				if (!ready)
					badInput("Nothing left to bill: it's all in a draft already");
				// the same unbilled time gives the same key, so a retry gets the draft Invloo
				// already made instead of a second one
				const ids = ready.entries.map((t) => t.id).sort();
				const idempotencyKey = createHash("sha256")
					.update(`${project.id}:${ids.join(",")}`)
					.digest("hex");
				const draft = await invlooTool<{ id: string; link: string }>(
					bearer,
					"createDraftInvoice",
					{
						workspace: setup.workspace,
						contactId: setup.contact_id,
						currency: setup.currency,
						lines: ready.lines,
						source: {
							app: "zadaci",
							url: `${ORIGIN}/w/${args.slug}/p/${project.id}`,
							label: project.title,
						},
						idempotencyKey,
					},
				).catch((e: unknown) => {
					audit("invloo.invoice.create", user.id, "failure", target);
					throw e;
				});
				if (!draft?.id || !/^https?:\/\//.test(draft.link ?? "")) {
					audit("invloo.invoice.create", user.id, "failure", target);
					throw new GraphQLError("Invloo didn't return the draft", {
						extensions: { code: "BAD_GATEWAY" },
					});
				}
				try {
					const inv = tables.project_invoice;
					await tx
						.insert(inv)
						.values({
							project_id: project.id,
							workspace: setup.workspace,
							invoice_id: draft.id,
							link: draft.link,
							total_minor: ready.totalMinor,
							currency: setup.currency,
							created_by: user.id,
						})
						.onConflictDoNothing();
					const [row] = await tx
						.select()
						.from(inv)
						.where(
							and(eq(inv.project_id, project.id), eq(inv.invoice_id, draft.id)),
						);
					await tx
						.insert(tables.project_invoice_entry)
						.values(
							ready.entries.map((t) => ({
								time_entry_id: t.id,
								invoice_id: row.id,
								seconds: t.seconds,
							})),
						)
						.onConflictDoNothing();
					audit("invloo.invoice.create", user.id, "success", {
						...target,
						invoiceId: draft.id,
						totalMinor: ready.totalMinor,
						currency: setup.currency,
					});
					return {
						...row,
						seconds: ready.entries.reduce((n, t) => n + t.seconds, 0),
					};
				} catch (e) {
					// the draft exists in Invloo: say which, so it can be found
					audit("invloo.invoice.create", user.id, "failure", {
						...target,
						invoiceId: draft.id,
					});
					throw e;
				}
			});
		},
	},
	ProjectBilling: {
		contactId: (r: Setup) => r.contact_id,
		contactName: (r: Setup) => r.contact_name,
		rateMinor: (r: Setup) => r.rate_minor,
	},
	InvoiceLine: { totalMinor: lineTotal },
	ProjectInvoice: {
		invoiceId: (r: { invoice_id: string }) => r.invoice_id,
		createdAt: (r: { created_at: Date }) => r.created_at.toISOString(),
		totalMinor: (r: { total_minor: number }) => r.total_minor,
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
