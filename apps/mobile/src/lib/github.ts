import * as WebBrowser from "expo-web-browser";
import {
	FINISH_GITHUB_CONNECT,
	GITHUB_APP_CONNECT_URL,
} from "@zadaci/shared/graphql/github-operations";
import { toast } from "@zadaci/shared/lib/toast";
import { graphql } from "./api";

// Connect GitHub from the app: GitHub's approval page in the browser, which answers to
// zadaci://github with a code the app hands the server as the signed-in person.

const finished = new Set<string>();

/** GitHub's answer (zadaci://github?code&state): true once connected. */
export async function finishGitHub(url: string): Promise<boolean> {
	const q = new URL(url).searchParams;
	const code = q.get("code");
	const state = q.get("state");
	if (!code || !state) {
		toast.error("Couldn't connect GitHub", {
			desc: "GitHub wasn't approved, so nothing changed.",
		});
		return false;
	}
	// the browser's answer and the app's link can both bring it: one is enough
	if (finished.has(state)) return true;
	finished.add(state);
	const result = await graphql(FINISH_GITHUB_CONNECT, { code, state })
		.then((d) => d.finishGitHubConnect)
		.catch(() => "failed");
	if (result === "account")
		toast.success("GitHub connected. Now pick a repo for a project.");
	else
		toast.error("Couldn't connect GitHub", {
			desc: "GitHub didn't answer as expected. Try again in a moment.",
		});
	return result === "account";
}

/** Off to GitHub to approve, and back. */
export async function connectGitHub(): Promise<boolean> {
	try {
		const { githubAppConnectUrl } = await graphql(GITHUB_APP_CONNECT_URL, {});
		const res = await WebBrowser.openAuthSessionAsync(
			githubAppConnectUrl,
			"zadaci://github",
		);
		return res.type === "success" ? finishGitHub(res.url) : false;
	} catch (e) {
		toast.error("Couldn't connect GitHub", { desc: (e as Error).message });
		return false;
	}
}
