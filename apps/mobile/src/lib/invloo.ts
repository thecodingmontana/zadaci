import * as WebBrowser from "expo-web-browser";
import {
	FINISH_INVLOO_CONNECT,
	INVLOO_CONNECT_URL,
} from "@zadaci/shared/graphql/invloo-operations";
import { toast } from "@zadaci/shared/lib/toast";
import { graphql } from "./api";

// Connect Invloo from the app, as GitHub (lib/github.ts): Invloo's approval page in the browser,
// which answers to zadaci://invloo with a code the app hands the server as the signed-in person.

const finished = new Set<string>();

/** Invloo's answer (zadaci://invloo?code&state): true once connected. */
export async function finishInvloo(url: string): Promise<boolean> {
	const q = new URL(url).searchParams;
	const state = q.get("state");
	if (!state) {
		toast.error("Couldn't connect Invloo", {
			desc: "Invloo didn't let Zadaci in. Try again.",
		});
		return false;
	}
	// the browser's answer and the app's link can both bring it: one is enough
	if (finished.has(state)) return true;
	finished.add(state);
	const code = q.get("code");
	const result = await graphql(FINISH_INVLOO_CONNECT, {
		state,
		...(code && { code }),
	})
		.then((d) => d.finishInvlooConnect)
		.catch(() => "failed");
	if (result === "account") toast.success("Invloo connected");
	else if (result === "cancelled") toast.info("You didn't connect Invloo");
	else
		toast.error("Couldn't connect Invloo", {
			desc: "Invloo didn't let Zadaci in. Try again.",
		});
	return result === "account";
}

/** Off to Invloo to approve, and back. */
export async function connectInvloo(): Promise<boolean> {
	try {
		const { invlooConnectUrl } = await graphql(INVLOO_CONNECT_URL, {});
		const res = await WebBrowser.openAuthSessionAsync(
			invlooConnectUrl,
			"zadaci://invloo",
		);
		return res.type === "success" ? finishInvloo(res.url) : false;
	} catch (e) {
		toast.error("Couldn't connect Invloo", { desc: (e as Error).message });
		return false;
	}
}
