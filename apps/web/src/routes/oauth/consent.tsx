import { createFileRoute, redirect } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AuthShell } from "#/components/auth/auth-shell";
import { Button } from "#/components/ui/button";
import { NOINDEX } from "@zadaci/shared/lib/seo";
import { getSession } from "#/lib/session";
import { toast } from "#/lib/toast";
import { useClientValue } from "#/lib/client-value";

// An AI agent (Claude Code, Cursor, …) asks to use Zadaci as you. Approving lets it do whatever
// your role allows in each of your workspaces, until you disconnect it in Settings.
export const Route = createFileRoute("/oauth/consent")({
	beforeLoad: async ({ location }) => {
		if (!(await getSession()))
			throw redirect({
				to: "/auth/signin",
				search: { redirect: `/oauth/consent${location.searchStr}` },
			});
	},
	head: () => ({ meta: [{ title: "Connect an app - Zadaci" }, NOINDEX] }),
	component: Consent,
});

type PublicClient = { client_name?: string; logo_uri?: string };

const LOCAL_HOSTS = ["localhost", "127.0.0.1", "[::1]"];

/** Where approving sends you: the redirect_uri the server signed into this page's address (the
 * app's name and website are whatever it registered itself with, so they prove nothing). */
function destination(search: string) {
	try {
		const url = new URL(new URLSearchParams(search).get("redirect_uri") ?? "");
		return { host: url.host, local: LOCAL_HOSTS.includes(url.hostname) };
	} catch {
		return null;
	}
}

const WHAT_IT_CAN_DO = [
	[
		"icon-[solar--folder-linear]",
		"See and change your projects, tasks, notes and bookmarks",
	],
	[
		"icon-[solar--chat-round-dots-linear]",
		"Read and post in your chats, and comment",
	],
	[
		"icon-[solar--shield-user-linear]",
		"Only what your role allows: nothing you can't do yourself",
	],
	["icon-[solar--link-broken-linear]", "Disconnect it any time in Settings"],
] as const;

function Consent() {
	const [client, setClient] = useState<PublicClient | null>(null);
	const [busy, setBusy] = useState<"accept" | "deny" | null>(null);
	// the signed request this page was opened with (the server renders before it can read it)
	const search = useClientValue<string | null>(
		() => window.location.search,
		null,
	);
	const clientId =
		search === null ? null : new URLSearchParams(search).get("client_id");
	const dest = search === null ? null : destination(search);

	useEffect(() => {
		if (!clientId) return;
		void fetch(
			`/api/auth/oauth2/public-client?client_id=${encodeURIComponent(clientId)}`,
		)
			.then((r) => (r.ok ? r.json() : null))
			.then((c: PublicClient | null) => setClient(c ?? {}))
			.catch(() => setClient({}));
	}, [clientId]);

	async function answer(accept: boolean) {
		setBusy(accept ? "accept" : "deny");
		try {
			const res = await fetch("/api/auth/oauth2/consent", {
				method: "POST",
				headers: {
					"content-type": "application/json",
					accept: "application/json",
				},
				// the signed request this page was opened with: the server checks nothing was changed
				body: JSON.stringify({
					accept,
					oauth_query: window.location.search.slice(1),
				}),
			});
			const data = (await res.json().catch(() => null)) as {
				url?: string;
				message?: string;
			} | null;
			if (!res.ok || !data?.url)
				throw new Error(
					data?.message ?? "This request expired. Connect again from your app.",
				);
			window.location.assign(data.url);
		} catch (error) {
			setBusy(null);
			toast.error("Couldn't finish connecting", {
				desc: (error as Error).message,
			});
		}
	}

	// until its details load, a neutral heading (not a flash of "An app")
	const name = client ? client.client_name?.trim() || "An app" : null;
	// the logo the app registered: https only, and loaded without telling it where you are
	const logo = client?.logo_uri?.startsWith("https://")
		? client.logo_uri
		: null;
	return (
		<AuthShell
			title={name ? `Connect ${name} to Zadaci` : "Connect an app"}
			description="It works as you, with your role in each workspace you belong to."
		>
			<div className="rounded-xl border bg-card text-card-foreground">
				<div className="flex items-center gap-3 border-b p-4">
					{logo ? (
						<img
							src={logo}
							alt=""
							width={44}
							height={44}
							referrerPolicy="no-referrer"
							className="size-11 shrink-0 rounded-xl object-cover"
						/>
					) : (
						<span className="grid size-11 shrink-0 place-items-center rounded-xl border">
							<span
								className="icon-[solar--widget-linear] size-5 text-muted-foreground"
								aria-hidden="true"
							/>
						</span>
					)}
					<div className="min-w-0">
						<p className="truncate font-semibold">{name ?? "\u00a0"}</p>
						{dest && (
							<p className="truncate text-xs text-muted-foreground">
								{dest.local ? "An app on this computer" : dest.host}
							</p>
						)}
					</div>
				</div>
				<div className="flex flex-col gap-3 p-4">
					<p className="text-xs font-medium text-muted-foreground">
						It will be able to
					</p>
					<ul className="flex flex-col gap-3 text-sm">
						{WHAT_IT_CAN_DO.map(([icon, text]) => (
							<li key={text} className="flex items-start gap-2.5">
								<span
									className={`${icon} mt-0.5 size-4 shrink-0 text-muted-foreground`}
									aria-hidden="true"
								/>
								<span>{text}</span>
							</li>
						))}
					</ul>
				</div>
			</div>
			<p className="text-xs text-pretty text-muted-foreground">
				{dest && !dest.local ? (
					<>
						Approving sends you to{" "}
						<b className="text-foreground">{dest.host}</b>. The name is what the
						app calls itself, so approve only if you're connecting it yourself
						right now and that's where it lives.
					</>
				) : (
					"Only approve an app you're connecting yourself right now."
				)}
			</p>
			<div className="flex gap-2">
				<Button
					variant="outline"
					size="lg"
					className="flex-1"
					disabled={!!busy}
					onClick={() => void answer(false)}
				>
					Deny
				</Button>
				<Button
					size="lg"
					className="flex-1"
					disabled={!!busy || !clientId}
					aria-busy={busy === "accept"}
					onClick={() => void answer(true)}
				>
					{busy === "accept" && (
						<span
							className="icon-[hugeicons--loading-03] size-4 animate-spin"
							aria-hidden="true"
						/>
					)}
					Approve
				</Button>
			</div>
		</AuthShell>
	);
}
