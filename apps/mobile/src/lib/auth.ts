import { expoClient } from "@better-auth/expo/client";
import { emailOTPClient, twoFactorClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";
import * as SecureStore from "expo-secure-store";
import { SITE_URL } from "./config";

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

/** Better Auth's refusal, as a sentence. */
export const authError = (error: { message?: string } | null | undefined) =>
	error?.message || "Something went wrong. Try again.";

/**
 * Google's page in an in-app browser, then back here: "signed-in", "two-factor" (the account has
 * a second step), "cancelled", or an error sentence.
 */
export async function signInWithGoogle(): Promise<string> {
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
