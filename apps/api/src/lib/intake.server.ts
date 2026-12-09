import { randomBytes } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { db, tables } from "@zadaci/db";
import { PRIORITIES } from "@zadaci/shared/lib/tasks";
import { actingAs, gql } from "./github-sync.server";
import { MCP_RESOURCE } from "./auth";
import { takeAllowance } from "./rate-limit.server";

// Intake forms (ZAD-160): a project's public link where anyone can send a request; each answer
// becomes a task in the project, made as whoever turned the form on (so their access applies).
// Spam: a hidden field bots fill in, and rate limits per sender and per form.
// shortcut: fixed fields (title, details, priority, name, email); custom fields if asked.

const origin = new URL(MCP_RESOURCE).origin;
export const intakeUrl = (token: string) => `${origin}/f/${token}`;

/** Turns a project's form on (made as the viewer) or off; the link, or null when off. */
export async function setIntakeForm(
	projectId: string,
	memberId: string,
	on: boolean,
) {
	if (!on) {
		await db
			.delete(tables.intake_form)
			.where(eq(tables.intake_form.project_id, projectId));
		return null;
	}
	await db
		.insert(tables.intake_form)
		.values({
			token: randomBytes(16).toString("hex"),
			project_id: projectId,
			member_id: memberId,
		})
		.onConflictDoNothing();
	return intakeFormUrl(projectId);
}

export async function intakeFormUrl(projectId: string) {
	const [row] = await db
		.select({ token: tables.intake_form.token })
		.from(tables.intake_form)
		.where(eq(tables.intake_form.project_id, projectId));
	return row ? intakeUrl(row.token) : null;
}

async function formOf(token: string) {
	const [row] = await db
		.select({
			projectId: tables.project.id,
			project: tables.project.title,
			workspace: tables.workspace.name,
			slug: tables.workspace.slug,
			userId: tables.workspace_members.user_id,
		})
		.from(tables.intake_form)
		.innerJoin(
			tables.project,
			eq(tables.project.id, tables.intake_form.project_id),
		)
		.innerJoin(
			tables.workspace_members,
			eq(tables.workspace_members.id, tables.intake_form.member_id),
		)
		.innerJoin(
			tables.workspace,
			eq(tables.workspace.id, tables.workspace_members.workspace_id),
		)
		.where(
			and(
				eq(tables.intake_form.token, token),
				isNull(tables.project.deleted_at),
				isNull(tables.workspace_members.deleted_at),
			),
		);
	return row;
}

const json = (body: unknown, status = 200) =>
	Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** GET /api/intake/:token: what the public page shows. */
export async function intakeInfo(token: string) {
	const form = await formOf(token);
	return form
		? json({ project: form.project, workspace: form.workspace })
		: json({ error: "This form doesn't exist or was turned off" }, 404);
}

const text = (v: unknown, max: number) =>
	typeof v === "string" ? v.trim().slice(0, max) : "";

/** POST /api/intake/:token: an answer becomes a task. */
export async function intakeSubmit(token: string, request: Request) {
	const form = await formOf(token);
	if (!form)
		return json({ error: "This form doesn't exist or was turned off" }, 404);
	let body: Record<string, unknown>;
	try {
		body = (await request.json()) as Record<string, unknown>;
	} catch {
		return json({ error: "Send the form as JSON" }, 400);
	}
	// bots fill in every field, people never see this one: pretend it worked
	if (text(body.website, 200)) return json({ ok: true });
	const title = text(body.title, 200);
	if (!title) return json({ error: "Say what you need in the title" }, 400);
	const ip =
		request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
	const hour = 60 * 60 * 1000;
	if (
		!(await takeAllowance(`intake-ip:${ip}`, 1, 10, hour)) ||
		!(await takeAllowance(`intake-form:${token}`, 1, 100, hour))
	)
		return json({ error: "Too many requests. Try again in an hour." }, 429);
	const ctx = await actingAs({ linker: form.userId, slug: form.slug });
	if (!ctx)
		return json({ error: "This form can't take requests right now" }, 503);
	const details = text(body.details, 9_000);
	const name = text(body.name, 100);
	const email = text(body.email, 200);
	const from = [name, email && `<${email}>`].filter(Boolean).join(" ");
	const priority = PRIORITIES.some((p) => p.id === body.priority)
		? (body.priority as string)
		: undefined;
	const result = await (
		await gql()
	).run<{ createTask: { id: string } }>(
		ctx,
		`mutation($slug: String!, $i: TaskInput!) { createTask(slug: $slug, input: $i) { id } }`,
		{
			i: {
				projectId: form.projectId,
				title,
				priority,
				description: `${details}${details ? "\n\n" : ""}Sent through the intake form${from ? ` by ${from}` : ""}`,
			},
		},
	);
	return "data" in result
		? json({ ok: true })
		: json({ error: "Couldn't send that. Try again." }, 502);
}
