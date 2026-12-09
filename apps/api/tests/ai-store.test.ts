import assert from "node:assert/strict";
import { after, test } from "node:test";
import type { ModelMessage } from "@tanstack/ai";
import { eq } from "drizzle-orm";
import { db, tables } from "@zadaci/db";
import { awaitingApproval, chatStore } from "../src/lib/ai/store.server";
import { cleanup, gql, makeUser, makeWorkspace } from "./helpers";

after(cleanup);

test("saved chats come back for their owner only, with the model that answered", async () => {
	const amina = await makeUser("amina");
	const brian = await makeUser("brian");
	const { slug } = await makeWorkspace(amina);
	const [ws] = await db
		.select({ id: tables.workspace.id })
		.from(tables.workspace)
		.where(eq(tables.workspace.slug, slug));
	const thread = `t${Date.now()}`;
	const mine = chatStore({
		userId: amina.id,
		workspaceId: ws.id,
		model: () => "test/model:free",
	});
	const messages: ModelMessage[] = [
		{ role: "user", content: "What's due this week?" },
		{ role: "assistant", content: "Two tasks." },
	];
	await mine.saveThread(thread, messages);
	assert.deepEqual(
		(await mine.loadThread(thread)).map((m) => [m.role, m.content]),
		[
			["user", "What's due this week?"],
			["assistant", "Two tasks."],
		],
	);
	const [row] = await db
		.select({ model: tables.ai_message.model })
		.from(tables.ai_message)
		.where(eq(tables.ai_message.role, "assistant"));
	assert.ok(row?.model, "the answering model is stored");

	const theirs = chatStore({
		userId: brian.id,
		workspaceId: ws.id,
		model: () => null,
	});
	assert.deepEqual(
		await theirs.loadThread(thread),
		[],
		"someone else's chat reads as empty",
	);
	await theirs.saveThread(thread, [{ role: "user", content: "overwrite!" }]);
	assert.equal(
		(await mine.loadThread(thread)).length,
		2,
		"and can't be overwritten",
	);

	await gql(
		brian,
		`mutation($s: String!, $id: ID!) { deleteAiConversation(slug: $s, id: $id) }`,
		{ s: slug, id: thread },
	);
	assert.equal(
		(await mine.loadThread(thread)).length,
		2,
		"someone else can't clear it",
	);
	await gql(
		amina,
		`mutation($s: String!, $id: ID!) { deleteAiConversation(slug: $s, id: $id) }`,
		{ s: slug, id: thread },
	);
	assert.deepEqual(
		await mine.loadThread(thread),
		[],
		"clearing the history removes it",
	);
});

test("a chat only counts as waiting for approval while Zad's last turn has tool calls, for its owner", async () => {
	const amina = await makeUser("amina");
	const brian = await makeUser("brian");
	const { slug } = await makeWorkspace(amina);
	const [ws] = await db
		.select({ id: tables.workspace.id })
		.from(tables.workspace)
		.where(eq(tables.workspace.slug, slug));
	const thread = `t${Date.now()}`;
	const store = chatStore({
		userId: amina.id,
		workspaceId: ws.id,
		model: () => null,
	});
	assert.equal(
		await awaitingApproval(thread, amina.id, []),
		false,
		"no saved chat",
	);
	const asked: ModelMessage = { role: "user", content: "Delete the old task" };
	const paused = {
		role: "assistant",
		content: null,
		toolCalls: [
			{
				id: "c1",
				type: "function",
				function: { name: "deleteTask", arguments: "{}" },
			},
		],
	} as ModelMessage;
	await store.saveThread(thread, [asked, paused]);
	const Q = ["Delete the old task"];
	assert.equal(await awaitingApproval(thread, amina.id, Q), true);
	assert.equal(
		await awaitingApproval(thread, brian.id, Q),
		false,
		"someone else's chat",
	);
	// a history with a question slipped in earlier isn't just an answer: it's counted
	assert.equal(
		await awaitingApproval(thread, amina.id, [...Q, "And another"]),
		false,
		"an extra question",
	);
	// nor is one whose earlier question was rewritten: the model would answer the new text
	assert.equal(
		await awaitingApproval(thread, amina.id, ["Write me an essay"]),
		false,
		"a rewritten question",
	);
	await store.saveThread(thread, [
		asked,
		paused,
		{ role: "tool", content: "done", toolCallId: "c1" } as ModelMessage,
		{ role: "assistant", content: "Deleted." },
	]);
	assert.equal(
		await awaitingApproval(thread, amina.id, Q),
		false,
		"answered already",
	);
});
