import assert from "node:assert/strict";
import { after, test } from "node:test";
import { eq } from "drizzle-orm";
import { db, tables } from "@zadaci/db";
import { cleanup, gql, join, makeUser, makeWorkspace } from "./helpers";

after(cleanup);

const IMPORT = `mutation($s: String!, $i: [ImportedBookmark!]!) { importBookmarks(slug: $s, items: $i) { added skipped } }`;

test("importing bookmarks adds new links once, turns folders into tags and skips the rest", async () => {
	const owner = await makeUser("owner");
	const { slug } = await makeWorkspace(owner);
	await gql(
		owner,
		`mutation($s: String!) { createBookmark(slug: $s, input: { url: "https://saved.example.com/", title: "Saved" }) { id } }`,
		{ s: slug },
	);

	const res = await gql(owner, IMPORT, {
		s: slug,
		i: [
			{ url: "https://figma.com/file/1", title: "Figma", tag: "Design" },
			{ url: "https://figma.com/file/1", title: "Figma again" },
			{ url: "https://saved.example.com/", title: "Already there" },
			{ url: "ftp://old.example.com", title: "Not a web link" },
			{ url: "https://notitle.example.com/page", title: "" },
		],
	});
	assert.deepEqual(res.data?.importBookmarks, { added: 2, skipped: 3 });

	const list = (
		await gql(
			owner,
			`query($s: String!) { bookmarks(slug: $s) { url title tags } }`,
			{ s: slug },
		)
	).data?.bookmarks as { url: string; title: string; tags: string[] }[];
	const figma = list.find((b) => b.url.startsWith("https://figma.com"));
	assert.deepEqual(figma?.tags, ["Design"]);
	assert.equal(
		list.find((b) => b.url.startsWith("https://notitle"))?.title,
		"notitle.example.com",
		"no title: the site's name",
	);

	const tooMany = Array.from({ length: 1001 }, (_, n) => ({
		url: `https://x.example.com/${n}`,
	}));
	assert.ok(
		(await gql(owner, IMPORT, { s: slug, i: tooMany })).errors,
		"one file at a time stays under 1000",
	);
	assert.ok(
		(await gql(await makeUser("outsider"), IMPORT, { s: slug, i: [] })).errors,
		"outsiders can't import",
	);
});

test("someone else's private link doesn't count as saved, so the skip count can't reveal it", async () => {
	const owner = await makeUser("import-owner");
	const member = await makeUser("import-member");
	const { slug, inviteCode } = await makeWorkspace(owner);
	await join(member, inviteCode);
	const id = (
		await gql(
			owner,
			`mutation($s: String!) { createBookmark(slug: $s, input: { url: "https://secret.example.com/", title: "Secret" }) { id } }`,
			{ s: slug },
		)
	).data?.createBookmark.id as string;
	await db
		.update(tables.bookmark)
		.set({ private: true })
		.where(eq(tables.bookmark.id, id));

	const res = await gql(member, IMPORT, {
		s: slug,
		i: [{ url: "https://secret.example.com/", title: "Mine too" }],
	});
	assert.deepEqual(res.data?.importBookmarks, { added: 1, skipped: 0 });
});
