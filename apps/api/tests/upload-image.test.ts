import assert from "node:assert/strict";
import { after, test } from "node:test";
import { app } from "../src/api";
import { cleanup, join, makeUser, makeWorkspace } from "./helpers";

after(cleanup);

// through the real Elysia app, so the route wiring is tested too
const post = async ({ request }: { request: Request }) => app.fetch(request);

const send = (cookie: string | null, fields: Record<string, string | Blob>) => {
	const form = new FormData();
	for (const [k, v] of Object.entries(fields)) form.set(k, v);
	return post({
		request: new Request("http://test/api/upload/image", {
			method: "POST",
			body: form,
			headers: cookie ? { cookie } : {},
		}),
	});
};
const png = (bytes: number) =>
	new File([new Uint8Array(bytes)], "a.png", { type: "image/png" });

test("pictures are checked before anything is uploaded", async () => {
	const owner = await makeUser("owner");
	const member = await makeUser("member");
	const { slug, inviteCode } = await makeWorkspace(owner);
	await join(member, inviteCode);

	assert.equal(
		(await send(null, { file: png(10), kind: "avatar" })).status,
		401,
	);
	const text = new File(["hi"], "a.txt", { type: "text/plain" });
	assert.equal(
		(await send(owner.cookie, { file: text, kind: "avatar" })).status,
		400,
	);
	const big = await send(owner.cookie, {
		file: png(5 * 1024 * 1024 + 1),
		kind: "avatar",
	});
	assert.equal(big.status, 400);
	assert.match((await big.json()).error, /5 MB/);
	const notAdmin = await send(member.cookie, {
		file: png(10),
		kind: "workspace",
		slug,
	});
	assert.equal(
		notAdmin.status,
		403,
		"a member can't change the workspace picture",
	);
	assert.equal(
		(await send(owner.cookie, { file: png(10), kind: "avatar" })).status,
		400,
		"not a real image",
	);
});

test("one person can't loop uploads: past 20 a minute they're refused", async () => {
	const owner = await makeUser("uploader");
	const statuses: number[] = [];
	// refused before any image work (a file that isn't an image answers 400, then 429)
	for (let i = 0; i < 22; i++)
		statuses.push(
			(
				await send(owner.cookie, {
					file: new File(["x"], "a.txt", { type: "text/plain" }),
					kind: "avatar",
				})
			).status,
		);
	assert.deepEqual([statuses[0], statuses[19], statuses[20]], [400, 400, 429]);
});
