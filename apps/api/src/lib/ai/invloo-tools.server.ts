import { toolDefinition } from "@tanstack/ai";
import { z } from "zod";
import { ID } from "@zadaci/shared/lib/ai/approval-tools";
import { type AiContext, run } from "./gql.server";
import { pageUrl } from "./tools.server";

// For Invloo (the invoicing app) once a business connects Zadaci: link an invoice to a project
// and bill its tracked time. MCP only; Zad has Billing in the project for this. Each is a GraphQL
// call as the signed-in person, so their project rights decide what works.

export const getTrackedTime = toolDefinition({
	name: "getTrackedTime",
	description:
		"A project's finished tracked time that no invoice has billed yet, per task (never per person), with a total. For turning time into invoice lines.",
	inputSchema: z.object({
		projectId: ID,
		taskIds: z
			.array(ID)
			.max(100)
			.optional()
			.describe("only these tasks; leave out for the whole project"),
	}),
}).server<AiContext>(async ({ projectId, taskIds }, { context }) => {
	const res = await run<{
		unbilledTime: { taskId: string; title: string; seconds: number }[];
	}>(
		context,
		`query($slug: String!, $p: ID!, $t: [ID!]) { unbilledTime(slug: $slug, projectId: $p, taskIds: $t) { taskId title seconds } }`,
		{ p: projectId, t: taskIds ?? null },
	);
	if ("error" in res) return { error: res.error };
	const tasks = res.data.unbilledTime.map((t) => ({
		...t,
		url: pageUrl(context.slug, projectId, t.taskId),
	}));
	return { tasks, seconds: tasks.reduce((n, t) => n + t.seconds, 0) };
});

export const linkInvoice = toolDefinition({
	name: "linkInvoice",
	description:
		'Show an Invloo invoice on a project, as "Invoiced" with a link to it. Sent again with the same invoiceId, it updates that one.',
	inputSchema: z.object({
		projectId: ID,
		invoice: z.object({
			workspace: z
				.string()
				.min(1)
				.max(64)
				.describe("the Invloo workspace's slug"),
			id: z.string().min(1).max(40).describe("the invoice's id in Invloo"),
			url: z.url().max(500),
			totalMinor: z.number().int().min(0),
			currency: z.string().length(3),
		}),
	}),
}).server<AiContext>(async ({ projectId, invoice: i }, { context }) => {
	const res = await run<{
		linkInvlooInvoice: { id: string; link: string };
	}>(
		context,
		`mutation($slug: String!, $p: ID!, $w: String!, $i: String!, $l: String!, $t: Float!, $c: String!) {
			linkInvlooInvoice(slug: $slug, projectId: $p, workspace: $w, invoiceId: $i, link: $l, totalMinor: $t, currency: $c) { id link } }`,
		{
			p: projectId,
			w: i.workspace,
			i: i.id,
			l: i.url,
			t: i.totalMinor,
			c: i.currency,
		},
	);
	return "error" in res
		? { error: res.error }
		: { linked: true, project: pageUrl(context.slug, projectId) };
});

export const unlinkInvoice = toolDefinition({
	name: "unlinkInvoice",
	description:
		"Take an invoice linkInvoice added off a project. Drafts made in Zadaci from tracked time stay.",
	inputSchema: z.object({
		projectId: ID,
		invoiceId: z.string().min(1).max(40),
	}),
}).server<AiContext>(async ({ projectId, invoiceId }, { context }) => {
	const res = await run<{ unlinkInvlooInvoice: boolean }>(
		context,
		`mutation($slug: String!, $p: ID!, $i: String!) { unlinkInvlooInvoice(slug: $slug, projectId: $p, invoiceId: $i) }`,
		{ p: projectId, i: invoiceId },
	);
	return "error" in res
		? { error: res.error }
		: { unlinked: res.data.unlinkInvlooInvoice };
});

export const INVLOO_TOOLS = [getTrackedTime, linkInvoice, unlinkInvoice];
