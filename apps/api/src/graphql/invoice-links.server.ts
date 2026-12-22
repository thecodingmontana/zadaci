import {
	and,
	asc,
	desc,
	eq,
	inArray,
	isNotNull,
	isNull,
	sql,
} from "drizzle-orm";
import { db, tables } from "@zadaci/db";
import { userClock } from "../lib/ai/limits.server";
import { audit } from "../lib/invloo.server";
import { requireProject } from "./projects.server";
import { badInput, type GraphQLContext } from "./schema.server";

// What Invloo (the invoicing app) needs once a business connects Zadaci there: the time tracked on
// a project, to bill, and a place to note the invoice made from it, so the project and its tasks
// show "Invoiced: INV-0012". Invloo calls these over MCP as the person who connected it, so their
// role in the project decides: anyone who sees it can read the time, only editors link invoices.

export const invoiceLinkTypeDefs = /* GraphQL */ `
	"an invoice in Invloo made from this work"
	type InvoiceLink {
		number: String!
		"the invoice's page in Invloo"
		url: String!
		"Invloo's word for it, e.g. draft, sent, paid"
		status: String!
		"whole minor units (cents)"
		totalMinor: Float!
		currency: String!
		"the project's tasks it covers; empty when it's for the whole project"
		taskIds: [ID!]!
		updatedAt: String!
	}

	type TrackedTask {
		taskId: ID!
		title: String!
		seconds: Int!
	}

	"finished time entries on a project's tasks, per task"
	type TrackedTime {
		tasks: [TrackedTask!]!
		totalSeconds: Int!
	}

	input InvoiceLinkInput {
		number: String!
		url: String!
		status: String!
		totalMinor: Float!
		currency: String!
	}

	extend type Query {
		"time logged on a project's tasks, from and to inclusive (YYYY-MM-DD, in your time zone)"
		trackedTime(
			slug: String!
			projectId: ID!
			taskIds: [ID!]
			from: String
			to: String
		): TrackedTime!
	}

	extend type Mutation {
		"note an Invloo invoice on a project (and some of its tasks); the same url again updates it"
		linkInvoice(
			slug: String!
			projectId: ID!
			taskIds: [ID!]
			invoice: InvoiceLinkInput!
		): InvoiceLink!
		unlinkInvoice(slug: String!, projectId: ID!, url: String!): Boolean!
	}

	extend type Project {
		invoiceLinks: [InvoiceLink!]!
	}

	extend type Task {
		invoiceLinks: [InvoiceLink!]!
	}
`;

type Link = typeof tables.invoice_link.$inferSelect;
const out = (l: Link) => ({
	number: l.number,
	url: l.url,
	status: l.status,
	totalMinor: l.total_minor,
	currency: l.currency,
	taskIds: l.task_ids,
	updatedAt: l.updated_at.toISOString(),
});

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const day = (value: string | null | undefined, what: string) => {
	if (value == null) return null;
	if (!DAY.test(value) || Number.isNaN(Date.parse(value)))
		badInput(`${what} must be a date like 2026-12-01`);
	return value;
};

/** The given ids, each one a live task of this project; a stranger's id is refused, not skipped. */
async function projectTasks(
	projectId: string,
	ids: string[] | null | undefined,
) {
	const wanted = [...new Set(ids ?? [])];
	if (wanted.length > 200) badInput("Up to 200 tasks at a time");
	if (!wanted.length) return [];
	const found = await db
		.select({ id: tables.task.id })
		.from(tables.task)
		.where(
			and(
				inArray(tables.task.id, wanted),
				eq(tables.task.project_id, projectId),
				isNull(tables.task.deleted_at),
			),
		);
	if (found.length !== wanted.length)
		badInput("Some of those tasks aren't in this project");
	return wanted;
}

function invoiceInput(i: {
	number: string;
	url: string;
	status: string;
	totalMinor: number;
	currency: string;
}) {
	const number = i.number.trim();
	const status = i.status.trim().toLowerCase();
	const currency = i.currency.trim().toUpperCase();
	if (!number || number.length > 40)
		badInput("The invoice number is 1 to 40 characters");
	if (!status || status.length > 20)
		badInput("The status is 1 to 20 characters");
	if (!/^[A-Z]{3}$/.test(currency)) badInput("The currency is a code like KES");
	if (!Number.isSafeInteger(i.totalMinor) || i.totalMinor < 0)
		badInput("The total is whole minor units (cents), 0 or more");
	let url: URL;
	try {
		url = new URL(i.url);
	} catch {
		return badInput("The invoice url isn't a link");
	}
	// shown as a link to everyone in the project: only a real web page, never javascript: or data:
	if (url.protocol !== "https:" || i.url.length > 500)
		badInput("The invoice url must be an https link");
	return {
		number,
		status,
		currency,
		total_minor: i.totalMinor,
		url: url.toString(),
	};
}

export const invoiceLinkResolvers = {
	Query: {
		trackedTime: async (
			_: unknown,
			args: {
				slug: string;
				projectId: string;
				taskIds?: string[] | null;
				from?: string | null;
				to?: string | null;
			},
			ctx: GraphQLContext,
		) => {
			const { user, project } = await requireProject(
				ctx,
				args.slug,
				args.projectId,
			);
			const from = day(args.from, "from");
			const to = day(args.to, "to");
			if (from && to && from > to) badInput("from is after to");
			const only = await projectTasks(project.id, args.taskIds);
			const { timeZone } = await userClock(user.id);
			const e = tables.time_entry;
			// the day each entry started on, in the person's own time zone
			const started = sql`(${e.started_at} at time zone ${timeZone})::date`;
			const rows = await db
				.select({
					taskId: tables.task.id,
					title: tables.task.name,
					seconds: sql<number>`round(sum(extract(epoch from ${e.ended_at} - ${e.started_at})))::int`,
				})
				.from(e)
				.innerJoin(tables.task, eq(tables.task.id, e.task_id))
				.where(
					and(
						eq(tables.task.project_id, project.id),
						isNull(tables.task.deleted_at),
						// a running timer isn't time yet
						isNotNull(e.ended_at),
						only.length ? inArray(tables.task.id, only) : undefined,
						from ? sql`${started} >= ${from}::date` : undefined,
						to ? sql`${started} <= ${to}::date` : undefined,
					),
				)
				.groupBy(tables.task.id, tables.task.name)
				.orderBy(desc(sql`3`), asc(tables.task.name));
			const tasks = rows
				.map((r) => ({ ...r, seconds: Number(r.seconds) }))
				.filter((r) => r.seconds > 0);
			return {
				tasks,
				totalSeconds: tasks.reduce((n, t) => n + t.seconds, 0),
			};
		},
	},
	Mutation: {
		linkInvoice: async (
			_: unknown,
			args: {
				slug: string;
				projectId: string;
				taskIds?: string[] | null;
				invoice: Parameters<typeof invoiceInput>[0];
			},
			ctx: GraphQLContext,
		) => {
			const { user, project } = await requireProject(
				ctx,
				args.slug,
				args.projectId,
				{
					right: "edit",
				},
			);
			const invoice = invoiceInput(args.invoice);
			const task_ids = await projectTasks(project.id, args.taskIds);
			const [link] = await db
				.insert(tables.invoice_link)
				.values({
					project_id: project.id,
					...invoice,
					task_ids,
					linked_by: user.id,
				})
				.onConflictDoUpdate({
					target: [tables.invoice_link.project_id, tables.invoice_link.url],
					set: {
						...invoice,
						task_ids,
						linked_by: user.id,
						updated_at: new Date(),
					},
				})
				.returning();
			if (!link) throw new Error("The invoice link wasn't saved");
			audit("invoice_link.link", user.id, "success", {
				type: "project",
				id: project.id,
				invoice: invoice.number,
				url: invoice.url,
				tasks: task_ids.length,
			});
			return out(link);
		},
		unlinkInvoice: async (
			_: unknown,
			args: { slug: string; projectId: string; url: string },
			ctx: GraphQLContext,
		) => {
			const { user, project } = await requireProject(
				ctx,
				args.slug,
				args.projectId,
				{
					right: "edit",
				},
			);
			const gone = await db
				.delete(tables.invoice_link)
				.where(
					and(
						eq(tables.invoice_link.project_id, project.id),
						eq(tables.invoice_link.url, args.url),
					),
				)
				.returning({ number: tables.invoice_link.number });
			if (gone.length)
				audit("invoice_link.unlink", user.id, "success", {
					type: "project",
					id: project.id,
					invoice: gone[0]?.number,
				});
			return gone.length > 0;
		},
	},
	Project: {
		// shortcut: one query per project; only an open project asks for it
		invoiceLinks: async (p: { id: string }) =>
			(
				await db
					.select()
					.from(tables.invoice_link)
					.where(eq(tables.invoice_link.project_id, p.id))
					.orderBy(desc(tables.invoice_link.updated_at))
			).map(out),
	},
	Task: {
		// shortcut: one query per task; only an open task asks for it
		invoiceLinks: async (t: {
			id: string;
			project_id?: string;
			projectId?: string;
		}) =>
			(
				await db
					.select()
					.from(tables.invoice_link)
					.where(sql`${t.id} = any(${tables.invoice_link.task_ids})`)
					.orderBy(desc(tables.invoice_link.updated_at))
			).map(out),
	},
};
