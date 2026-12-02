import * as SecureStore from "./storage";

// An invite link opened while signed out: kept until it's accepted, declined or found dead, so
// signing in (or making an account) comes back to it, as the website's ?redirect does.
const KEY = "zadaci.invite";
let invite: string | null = null;

export async function loadInvite() {
	invite = await SecureStore.getItemAsync(KEY).catch(() => null);
}

/** The invite code waiting for the signed-in account, if any. */
export const pendingInvite = () => invite;

export function rememberInvite(code: string) {
	invite = code;
	SecureStore.setItemAsync(KEY, code).catch(() => {});
}

export function forgetInvite() {
	invite = null;
	SecureStore.deleteItemAsync(KEY).catch(() => {});
}
