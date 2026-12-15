import { randomInt } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { Resend } from "resend";
import { db, tables } from "@zadaci/db";
import { actingAs, gql } from "./github-sync.server";
import { env } from "../env";
import { recordError } from "./ops.server";
import { takeAllowance } from "./rate-limit.server";

// Email to task (ZAD-154): each person gets an address per project; mail sent there becomes a task
// in that project, made as them (so their access applies), subject → title, text → description.
// Resend receives it and posts email.received to /api/inbound-email (signed with
// RESEND_WEBHOOK_SECRET); the body isn't in the webhook, so it's fetched by id.
// shortcut: attachments aren't copied onto the task; add them via the Attachments API if asked.

const ALPHABET = "abcdefghijkmnpqrstuvwxyz23456789";
const newToken = () =>
	Array.from({ length: 14 }, () => ALPHABET[randomInt(ALPHABET.length)]).join(
		"",
	);

/** The viewer's address for a project, made on first ask; null while email to task is off. */
export async function taskEmailAddress(memberId: string, projectId: string) {
	const domain = env.INBOUND_EMAIL_DOMAIN;
	if (!domain) return null;
	const mine = and(
		eq(tables.task_email.member_id, memberId),
		eq(tables.task_email.project_id, projectId),
	);
	// two first asks at once: the unique index keeps one, and both read it back
	await db
		.insert(tables.task_email)
		.values({ token: newToken(), member_id: memberId, project_id: projectId })
		.onConflictDoNothing();
	const [row] = await db.select().from(tables.task_email).where(mine);
	return row ? `${row.token}@${domain}` : null;
}

export type ReceivedEmail = {
	id: string;
	from: string;
	subject: string;
	text: string;
};

/** Mail that reached one of our addresses becomes a task; ids of the tasks made. */
export async function tasksFromEmail(to: string[], email: ReceivedEmail) {
	const domain = env.INBOUND_EMAIL_DOMAIN?.toLowerCase();
	const made: string[] = [];
	// "Name <token@domain>" or a bare address: the same address both ways is one task
	const bare = (a: string) =>
		(a.match(/<([^>]+)>/)?.[1] ?? a).toLowerCase().trim();
	for (const address of new Set(to.map(bare))) {
		const [token, at] = address.split("@");
		if (!token || at !== domain) continue;
		const [row] = await db
			.select({
				projectId: tables.task_email.project_id,
				userId: tables.workspace_members.user_id,
				slug: tables.workspace.slug,
			})
			.from(tables.task_email)
			.innerJoin(
				tables.workspace_members,
				eq(tables.workspace_members.id, tables.task_email.member_id),
			)
			.innerJoin(
				tables.workspace,
				eq(tables.workspace.id, tables.workspace_members.workspace_id),
			)
			.where(
				and(
					eq(tables.task_email.token, token),
					isNull(tables.workspace_members.deleted_at),
				),
			);
		if (!row) continue;
		// the address gets around (CC lines, forwards): a flood can't fill the project with tasks
		if (!(await takeAllowance(`inbound-email:${token}`, 1, 50, 60 * 60_000))) {
			await recordError(
				"inbound-email",
				`email to ${token} over the hourly limit`,
			);
			continue;
		}
		const ctx = await actingAs({ linker: row.userId, slug: row.slug });
		if (!ctx) continue;
		// Resend retries an event (a timeout, an error on another address): one task per address
		const [claimed] = await db
			.insert(tables.inbound_email)
			.values({ email_id: email.id, token })
			.onConflictDoNothing()
			.returning();
		if (!claimed) continue;
		const body = email.text.trim().slice(0, 9_000);
		const result = await (
			await gql()
		).run<{ createTask: { id: string } }>(
			ctx,
			`mutation($slug: String!, $i: TaskInput!) { createTask(slug: $slug, input: $i) { id } }`,
			{
				i: {
					projectId: row.projectId,
					title: email.subject.trim().slice(0, 200) || "Email with no subject",
					description: `${body}${body ? "\n\n" : ""}From ${email.from}`,
				},
			},
		);
		if ("data" in result) made.push(result.data.createTask.id);
		else
			// not lost without a trace: e.g. the address's owner can no longer add tasks there
			await recordError(
				"inbound-email",
				`email to ${token} made no task: ${JSON.stringify(result)}`,
			);
	}
	return made;
}

/** /api/inbound-email: Resend's email.received webhook. */
export async function inboundEmail(request: Request) {
	if (
		!env.RESEND_WEBHOOK_SECRET ||
		!env.RESEND_API_KEY ||
		!env.INBOUND_EMAIL_DOMAIN
	)
		return new Response("Email to task is off", { status: 404 });
	const resend = new Resend(env.RESEND_API_KEY);
	const payload = await request.text();
	let event: {
		type: string;
		data: { email_id: string; to?: string[]; received_for?: string[] };
	};
	try {
		event = resend.webhooks.verify({
			payload,
			headers: {
				id: request.headers.get("svix-id") ?? "",
				timestamp: request.headers.get("svix-timestamp") ?? "",
				signature: request.headers.get("svix-signature") ?? "",
			},
			webhookSecret: env.RESEND_WEBHOOK_SECRET,
		}) as unknown as typeof event;
	} catch {
		return new Response("Bad signature", { status: 401 });
	}
	if (event.type !== "email.received") return new Response("ok");
	const { data, error } = await resend.emails.receiving.get(
		event.data.email_id,
	);
	// a fetch that fails is retried by Resend, so say so
	if (error || !data)
		return new Response("Couldn't fetch the email", { status: 502 });
	await tasksFromEmail(
		[...(event.data.to ?? []), ...(event.data.received_for ?? [])],
		{
			id: event.data.email_id,
			from: data.from,
			subject: data.subject ?? "",
			text: data.text ?? "",
		},
	);
	return new Response("ok");
}
