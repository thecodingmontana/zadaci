import { expoClient } from "@better-auth/expo/client";
import { emailOTPClient, twoFactorClient } from "better-auth/client/plugins";
import {
	GoogleSignin,
	isErrorWithCode,
	isSuccessResponse,
	statusCodes,
} from "@react-native-google-signin/google-signin";
import { createAuthClient } from "better-auth/react";
import { Platform } from "react-native";
import { GOOGLE_WEB_CLIENT_ID, SITE_URL } from "./config";
import * as SecureStore from "./storage";
import { forgetWorkspace } from "./workspaces";

/**
 * Zadaci accounts, signed in from the app: Google, or a 6-digit code by email, then the second
 * step when the account has one. The Expo plugin keeps the session cookie in SecureStore.
 */
export const authClient = createAuthClient({
	baseURL: SITE_URL,
	plugins: [
		expoClient({
			scheme: "zadaci",
			storagePrefix: "zadaci",
			storage: SecureStore,
		}),
		emailOTPClient(),
		twoFactorClient(),
	],
});

/**
 * Signs out on the server first: the screens change only once it has agreed (the session going
 * away is what takes you to sign-in). Offline, or closed midway, you simply stay signed in; and if
 * the server signed you out but the app closed before hearing back, the next start finds no
 * session and shows sign-in. Returns null when signed out, or why it couldn't.
 */
export async function signOut(): Promise<string | null> {
	// while still signed in: the server stops pushing to this phone (imported here, not at the
	// top: push talks to the server, which needs this file)
	await import("./push").then((m) => m.unregisterPush()).catch(() => {});
	try {
		const { error } = await authClient.signOut();
		if (error) return authError(error);
	} catch {
		return "Couldn't reach Zadaci. Check your connection and try again.";
	}
	forgetWorkspace();
	// what this account saved on the phone goes too (only on signing out: a session that hasn't
	// loaded yet, offline, also reads as signed out and must keep it)
	void import("./db")
		.then((m) => m.keepDataOf(null))
		.then(() => import("./persist"))
		.then((m) => m.forgetSavedData())
		.catch(() => {});
	// the next account mustn't see this one's focus session or running-timer notification
	void import("./focus").then((m) => m.forgetFocus()).catch(() => {});
	void import("./timer").then((m) => m.showTimer("", null)).catch(() => {});
	// the next "Continue with Google" asks which account again
	if (Platform.OS === "android") void GoogleSignin.signOut().catch(() => {});
	return null;
}

/** Better Auth's refusal, as a sentence. */
export const authError = (error: { message?: string } | null | undefined) =>
	error?.message || "Something went wrong. Try again.";

/**
 * "Continue with Google": Android's own account picker gives a Google ID token for the website's
 * client, which the server checks. Falls back to the browser where that can't run. Returns
 * "signed-in", "two-factor" (the account has a second step), "cancelled", or an error sentence.
 */
export async function signInWithGoogle(): Promise<string> {
	return (await nativeGoogle()) ?? browserGoogle();
}

let configured = false;

/** null when the native way can't run here (no Play services, app not registered with Google). */
async function nativeGoogle(): Promise<string | null> {
	if (Platform.OS !== "android" || !GOOGLE_WEB_CLIENT_ID) return null;
	if (!configured) {
		GoogleSignin.configure({ webClientId: GOOGLE_WEB_CLIENT_ID });
		configured = true;
	}
	let token: string | null;
	try {
		await GoogleSignin.hasPlayServices();
		const picked = await GoogleSignin.signIn();
		if (!isSuccessResponse(picked)) return "cancelled";
		token = picked.data.idToken;
	} catch (error) {
		if (isErrorWithCode(error) && error.code === statusCodes.SIGN_IN_CANCELLED)
			return "cancelled";
		return null;
	} finally {
		// the account is chosen each time, as on the website
		void GoogleSignin.signOut().catch(() => {});
	}
	if (!token) return null;
	const { data, error } = await authClient.signIn.social({
		provider: "google",
		idToken: { token },
	});
	if (error) return authError(error);
	return (data as { twoFactorRedirect?: boolean } | null)?.twoFactorRedirect
		? "two-factor"
		: "signed-in";
}

/** Google's page in an in-app browser, then back here. */
async function browserGoogle(): Promise<string> {
	const { error } = await authClient.signIn.social({
		provider: "google",
		callbackURL: "/",
	});
	if (error) return authError(error);
	const cookie = await authClient.getCookie();
	if (/session_token=/.test(cookie)) return "signed-in";
	if (/two_factor=/.test(cookie)) return "two-factor";
	return "cancelled";
}

/** Re-read the session after signing in somewhere `useSession` doesn't hear about (the browser). */
export const refreshSession = () => authClient.$store.notify("$sessionSignal");
