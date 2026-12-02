import * as SecureStore from "./storage";

// A code emailed for signing in, remembered while it's still good (the server's codes last 10
// minutes): if Android closes the app while you fetch it from your inbox, the app reopens on the
// code screen instead of starting over.
const KEY = "zadaci.code-sent";
const LIFETIME = 10 * 60_000;

export const rememberCodeSent = (email: string) =>
	SecureStore.setItemAsync(
		KEY,
		JSON.stringify({ email, at: Date.now() }),
	).catch(() => {});

export const forgetCodeSent = () =>
	SecureStore.deleteItemAsync(KEY).catch(() => {});

/** The address a code went to, while that code can still be used. */
export async function pendingCode(): Promise<string | null> {
	try {
		const saved = await SecureStore.getItemAsync(KEY);
		if (!saved) return null;
		const { email, at } = JSON.parse(saved) as { email: string; at: number };
		return Date.now() - at < LIFETIME ? email : null;
	} catch {
		return null;
	}
}
