import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { auth } from "../src/lib/auth";
import { cleanup, makeUser } from "./helpers";

after(cleanup);

// The app's native Google sign-in sends the ID token Android's account picker gave it. Google's
// check of the token is stubbed: the token "names" the address it signs in.
before(async () => {
	const ctx = await auth.$context;
	const google = ctx.socialProviders.find((p) => p.id === "google");
	assert.ok(google);
	// the provider reads its options object as built, so change that object
	Object.assign(google.options ?? {}, {
		verifyIdToken: async (token: string) => token.startsWith("ok:"),
		getUserInfo: async ({ idToken }: { idToken?: string }) => {
			const email = String(idToken).slice(3);
			return {
				user: { id: `g-${email}`, email, name: email, emailVerified: true },
				data: { sub: `g-${email}` },
			};
		},
	});
});

const withToken = (token: string) =>
	auth.handler(
		new Request("http://localhost:3000/api/auth/sign-in/social", {
			method: "POST",
			headers: {
				"content-type": "application/json",
				"expo-origin": "zadaci://",
				"x-forwarded-for": `198.51.100.${Math.floor(Math.random() * 250) + 1}`,
			},
			body: JSON.stringify({ provider: "google", idToken: { token } }),
		}),
	);

test("the app signs in with a Google ID token, and a bad one doesn't", async () => {
	const me = await makeUser("google-token", false);
	const bad = await withToken(`forged:${me.email}`);
	assert.notEqual(bad.status, 200);

	const ok = await withToken(`ok:${me.email}`);
	assert.equal(ok.status, 200, await ok.clone().text());
	assert.match(ok.headers.get("set-cookie") ?? "", /session_token=/);
});

test("a Google ID token still needs the account's second step", async () => {
	const me = await makeUser("google-token-2fa", true);
	const res = await withToken(`ok:${me.email}`);
	const body = (await res.json()) as {
		twoFactorRedirect?: boolean;
		twoFactorMethods?: string[];
	};
	assert.equal(body.twoFactorRedirect, true);
	assert.deepEqual(body.twoFactorMethods, ["totp"]);
	assert.doesNotMatch(
		res.headers.get("set-cookie") ?? "",
		/session_token=[^;]{10,}/,
		"no session yet",
	);
});
