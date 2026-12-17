import * as Clipboard from "expo-clipboard";
import { Button, Skeleton, Spinner, useThemeColor } from "heroui-native";
import { type ReactNode, useCallback, useEffect, useState } from "react";
import {
	Image,
	Linking,
	Modal,
	Pressable,
	ScrollView,
	Text,
	TextInput,
	View,
} from "react-native";
import {
	DISCONNECT_GITHUB_ACCOUNT,
	GITHUB_ACCOUNT,
} from "@zadaci/shared/graphql/github-operations";
import {
	DISCONNECT_INVLOO,
	INVLOO_ACCOUNT,
} from "@zadaci/shared/graphql/invloo-operations";
import { describeDevice } from "@zadaci/shared/lib/devices";
import { ago } from "@zadaci/shared/lib/time";
import { toast } from "@zadaci/shared/lib/toast";
import { unwrap } from "@zadaci/shared/lib/session";
import { AppLogo } from "@/app-logo";
import { Icon, type IconName, iconOf } from "@/icons";
import { graphql } from "@/lib/api";
import { InvlooLogo } from "@/invloo-logo";
import { connectGitHub } from "@/lib/github";
import { connectInvloo } from "@/lib/invloo";
import { authClient, signOut } from "@/lib/auth";
import { SITE_URL } from "@/lib/config";
import { addPasskey } from "@/lib/passkey";
import { useQuery } from "@/lib/query";
import { noOutline, useQ } from "@/workspace/task-bits";
import { ConfirmModal } from "./confirm";
import { SBlock, SettingsHeader } from "./ui";

// The website's Security sections (components/settings/security.tsx): passkeys, sessions with the
// connected apps under them, and two-factor authentication.

const copy = (text: string, what: string) =>
	void Clipboard.setStringAsync(text).then(
		() => toast.success(`Copied ${what}`),
		() => toast.error(`Couldn't copy the ${what}`),
	);

// an AI agent's logo when we know it by name, as on the website
const BRANDS: [RegExp, IconName][] = [
	[/claude|anthropic/i, "logos:claude-icon"],
	[/cursor/i, "simple-icons:cursor"],
	[/copilot/i, "logos:github-copilot"],
	[/vs ?code|visual studio code/i, "logos:visual-studio-code"],
	[/codex|openai|chatgpt/i, "logos:openai-icon"],
	[/gemini/i, "simple-icons:googlegemini"],
	[/cline/i, "simple-icons:cline"],
	[/jetbrains|intellij|webstorm/i, "logos:jetbrains"],
	[/perplexity/i, "logos:perplexity-icon"],
	[/mistral/i, "logos:mistral-ai-icon"],
	[/replit/i, "logos:replit-icon"],
	[/windsurf|codeium/i, "simple-icons:windsurf"],
	[/\bzed\b/i, "simple-icons:zedindustries"],
];
const agentIcon = (name: string): IconName =>
	BRANDS.find(([re]) => re.test(name))?.[1] ?? "solar:plug-circle-linear";

/** A small coloured label beside a row's name, as the website's .badge. */
function Badge({ children, color }: { children: string; color: string }) {
	return (
		<View
			className="rounded-md px-1.5 py-0.5"
			style={{ backgroundColor: `${color}22` }}
		>
			<Text className="font-medium text-[11px]" style={{ color }}>
				{children}
			</Text>
		</View>
	);
}

/** One row of a list: an icon and name (with a badge), a line under it, and its buttons. */
function ItemRow({
	icon,
	logo,
	name,
	badge,
	d,
	children,
}: {
	/** "zadaci": the app's own icon, for its sign-ins */
	icon: IconName | "zadaci" | "invloo";
	/** the app's registered logo, shown instead of the icon */
	logo?: string | null;
	name: string;
	badge?: ReactNode;
	d: string;
	children?: ReactNode;
}) {
	const q = useQ();
	return (
		<View className="gap-3 border-b border-border py-4">
			<View className="gap-1">
				<View className="flex-row flex-wrap items-center gap-2">
					{logo ? (
						<Image
							source={{ uri: logo }}
							style={{ width: 16, height: 16, borderRadius: 4 }}
							accessibilityIgnoresInvertColors
						/>
					) : icon === "zadaci" ? (
						<AppLogo size={16} radius={4} />
					) : icon === "invloo" ? (
						<InvlooLogo size={16} />
					) : (
						<Icon name={icon} size={16} color={q.text2} />
					)}
					<Text className="font-medium text-[14px] text-foreground">
						{name}
					</Text>
					{badge}
				</View>
				<Text className="font-normal text-sm" style={{ color: q.text2 }}>
					{d}
				</Text>
			</View>
			{children && <View className="flex-row flex-wrap gap-2">{children}</View>}
		</View>
	);
}

/** A row still loading: one line, as the website's skeleton row. */
const LoadingRow = () => (
	<View className="border-b border-border py-4">
		<Skeleton className="h-3.5 w-48 rounded-md" />
	</View>
);

type Passkey = {
	id: string;
	name?: string | null;
	createdAt: string;
	backedUp: boolean;
};

export function PasskeysSection({ title }: { title: string }) {
	const q = useQ();
	const onAccent = useThemeColor("accent-foreground");
	const [keys, setKeys] = useState<Passkey[] | null>(null);
	const [renaming, setRenaming] = useState<Passkey | null>(null);
	const [removing, setRemoving] = useState<Passkey | null>(null);
	const [adding, setAdding] = useState(false);

	const load = useCallback(
		() =>
			authClient
				.$fetch<Passkey[]>("/passkey/list-user-passkeys", { method: "GET" })
				.then(({ data }) => setKeys(data ?? [])),
		[],
	);
	useEffect(() => {
		void load();
	}, [load]);

	async function add() {
		setAdding(true);
		const error = await addPasskey();
		setAdding(false);
		if (!error) {
			toast.success("Passkey added", {
				desc: "Next time, sign in with your passkey.",
			});
			return load();
		}
		if (error === "cancelled") return;
		toast.error("Couldn't add a passkey", {
			desc:
				error === "unavailable"
					? "This phone can't make passkeys. Add one on the website instead."
					: error,
		});
	}

	return (
		<>
			<SettingsHeader
				title={title}
				lead="Sign in with your fingerprint, face, or device PIN instead of a code."
			/>
			{keys === null ? (
				<LoadingRow />
			) : keys.length === 0 ? (
				<Text className="py-3 font-normal text-sm" style={{ color: q.text3 }}>
					No passkeys yet.
				</Text>
			) : (
				keys.map((k) => (
					<ItemRow
						key={k.id}
						icon="solar:key-minimalistic-linear"
						name={k.name || "Passkey"}
						badge={k.backedUp && <Badge color={q.green}>Synced</Badge>}
						d={`Added ${new Date(k.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}`}
					>
						<Button
							size="sm"
							variant="secondary"
							onPress={() => setRenaming(k)}
						>
							<Button.Label>Rename</Button.Label>
						</Button>
						<Button size="sm" variant="ghost" onPress={() => setRemoving(k)}>
							<Button.Label style={{ color: q.red }}>Remove</Button.Label>
						</Button>
					</ItemRow>
				))
			)}
			<View className="mt-4 flex-row">
				<Button onPress={add} isDisabled={adding}>
					{adding ? (
						<Spinner color={onAccent} size="sm" />
					) : (
						<Icon
							name="solar:key-minimalistic-linear"
							size={16}
							color={onAccent}
						/>
					)}
					<Button.Label>Add a passkey</Button.Label>
				</Button>
			</View>
			<RenamePasskey
				passkey={renaming}
				onClose={() => setRenaming(null)}
				onRenamed={load}
			/>
			<ConfirmModal
				open={!!removing}
				onOpenChange={(o) => !o && setRemoving(null)}
				title="Remove this passkey?"
				body="You won't be able to sign in with it anymore."
				ok="Remove"
				danger
				onConfirm={async () => {
					if (!removing) return;
					await toast.promise(
						unwrap(
							authClient.$fetch("/passkey/delete-passkey", {
								method: "POST",
								body: { id: removing.id },
							}),
						),
						{
							loading: "Removing passkey…",
							success: "Passkey removed",
							error: "Couldn't remove passkey",
						},
					);
					void load();
				}}
			/>
		</>
	);
}

/** The website's "Rename passkey" dialog: a name, Cancel and Save. */
function RenamePasskey({
	passkey,
	onClose,
	onRenamed,
}: {
	passkey: Passkey | null;
	onClose: () => void;
	onRenamed: () => void;
}) {
	const q = useQ();
	const [name, setName] = useState("");
	// another passkey opens with its own name
	const [shownFor, setShownFor] = useState<Passkey | null>(null);
	if (passkey !== shownFor) {
		setShownFor(passkey);
		setName(passkey?.name ?? "");
	}
	async function save() {
		if (!passkey || !name.trim()) return;
		try {
			await toast.promise(
				unwrap(
					authClient.$fetch("/passkey/update-passkey", {
						method: "POST",
						body: { id: passkey.id, name: name.trim() },
					}),
				),
				{
					loading: "Renaming passkey…",
					success: "Passkey renamed",
					error: "Couldn't rename passkey",
				},
			);
		} catch {
			return;
		}
		onClose();
		onRenamed();
	}
	return (
		<Modal
			transparent
			visible={!!passkey}
			animationType="fade"
			onRequestClose={onClose}
		>
			<View className="flex-1 justify-center bg-black/40 px-5">
				<Pressable
					className="absolute inset-0"
					accessibilityLabel="Close"
					onPress={onClose}
				/>
				<View className="gap-3 rounded-2xl bg-surface p-5">
					<Text className="font-semibold text-[14px] text-foreground">
						Rename passkey
					</Text>
					<View className="gap-1.5">
						<Text className="font-medium text-sm text-foreground">Name</Text>
						<TextInput
							accessibilityLabel="Name"
							value={name}
							onChangeText={setName}
							maxLength={60}
							autoFocus
							placeholder="e.g. Pixel fingerprint"
							placeholderTextColor={q.text3}
							onSubmitEditing={save}
							style={noOutline}
							className="h-10 rounded-lg border border-border bg-field px-3 font-normal text-[14px] text-foreground"
						/>
					</View>
					<View className="mt-1 flex-row justify-end gap-2">
						<Button variant="outline" onPress={onClose}>
							<Button.Label>Cancel</Button.Label>
						</Button>
						<Button onPress={save} isDisabled={!name.trim()}>
							<Button.Label>Save</Button.Label>
						</Button>
					</View>
				</View>
			</View>
		</Modal>
	);
}

type SessionRow = {
	id: string;
	token: string;
	userAgent?: string | null;
	ipAddress?: string | null;
	updatedAt: string;
};

export function SessionsSection({ title }: { title: string }) {
	const q = useQ();
	const current = authClient.useSession().data;
	// "stale": better-auth only lists sessions for a sign-in from the last day
	const [sessions, setSessions] = useState<SessionRow[] | "stale" | null>(null);
	const [confirm, setConfirm] = useState(false);

	const load = useCallback(
		() =>
			authClient.listSessions().then(({ data, error }) => {
				if (error?.code === "SESSION_NOT_FRESH") return setSessions("stale");
				if (error)
					toast.error("Couldn't load your sessions", { desc: error.message });
				setSessions((data as unknown as SessionRow[] | null) ?? []);
			}),
		[],
	);
	useEffect(() => {
		void load();
	}, [load]);

	const currentId = current?.session.id;
	const sorted = [...(Array.isArray(sessions) ? sessions : [])].sort(
		(a, b) => Number(b.id === currentId) - Number(a.id === currentId),
	);

	return (
		<>
			<SettingsHeader
				title={title}
				lead="Devices currently signed in to your account."
			/>
			{sessions === null ? (
				<LoadingRow />
			) : sessions === "stale" ? (
				<View className="gap-3 border-b border-border py-4">
					<Text className="font-normal text-sm" style={{ color: q.text2 }}>
						For your security, sign in again to see and manage your sessions.
					</Text>
					<View className="flex-row">
						<Button
							size="sm"
							variant="secondary"
							// signing out takes you to sign-in; you come back signed in fresh
							onPress={() => void signOut()}
						>
							<Button.Label>Sign in again</Button.Label>
						</Button>
					</View>
				</View>
			) : (
				sorted.map((s) => {
					const mine = s.id === currentId;
					const device = describeDevice(s.userAgent);
					// the app's own sign-ins show its icon; browsers their logo
					const icon = device.app ? "zadaci" : iconOf(device.icon);
					return (
						<ItemRow
							key={s.id}
							icon={icon}
							name={device.label}
							badge={mine && <Badge color={q.green}>This device</Badge>}
							d={`${s.ipAddress || "Unknown location"} · ${mine ? "Active now" : ago(s.updatedAt)}`}
						>
							{!mine && (
								<Button
									size="sm"
									variant="secondary"
									onPress={() => {
										toast
											.promise(
												unwrap(authClient.revokeSession({ token: s.token })),
												{
													loading: "Signing out that session…",
													success: "Session signed out",
													error: "Couldn't sign out that session",
												},
											)
											.then(load)
											.catch(() => {});
									}}
								>
									<Button.Label>Sign out</Button.Label>
								</Button>
							)}
						</ItemRow>
					);
				})
			)}
			<View className="mt-4 flex-row">
				<Button
					variant="ghost"
					isDisabled={sorted.length <= 1}
					onPress={() => setConfirm(true)}
				>
					<Button.Label style={{ color: q.red }}>
						Sign out of all other sessions
					</Button.Label>
				</Button>
			</View>
			<ConfirmModal
				open={confirm}
				onOpenChange={setConfirm}
				title="Sign out of all other sessions?"
				body="You'll stay signed in on this device. Other devices will need to sign in again."
				ok="Sign out others"
				danger
				onConfirm={async () => {
					await toast.promise(unwrap(authClient.revokeOtherSessions()), {
						loading: "Signing out other sessions…",
						success: "Signed out of all other sessions",
						error: "Couldn't sign out other sessions",
					});
					void load();
				}}
			/>
			<ConnectedApps />
		</>
	);
}

// every MCP client takes the same address; how you give it to them differs
const MCP_URL = `${SITE_URL}/api/mcp`;
const SETUPS: {
	id: string;
	label: string;
	icon: IconName;
	how: string;
	code: (url: string) => string;
}[] = [
	{
		id: "claude",
		label: "Claude",
		icon: "logos:claude-icon",
		how: "In Claude (web, desktop or mobile): Settings → Connectors → Add custom connector, and paste this address.",
		code: (u) => u,
	},
	{
		id: "claude-code",
		label: "Claude Code",
		icon: "logos:claude-icon",
		how: "Run this in your terminal, then ask Claude Code anything about your Zadaci work.",
		code: (u) => `claude mcp add --transport http zadaci ${u}`,
	},
	{
		id: "codex",
		label: "Codex",
		icon: "logos:openai-icon",
		how: "Run these in your terminal: add Zadaci, then sign in.",
		code: (u) => `codex mcp add zadaci --url ${u}\ncodex mcp login zadaci`,
	},
	{
		id: "cursor",
		label: "Cursor",
		icon: "simple-icons:cursor",
		how: "Add this to ~/.cursor/mcp.json (or .cursor/mcp.json in a project).",
		code: (u) =>
			JSON.stringify({ mcpServers: { zadaci: { url: u } } }, null, 2),
	},
	{
		id: "vscode",
		label: "VS Code",
		icon: "logos:visual-studio-code",
		how: "Run this in your terminal to add Zadaci to VS Code.",
		code: (u) =>
			`code --add-mcp '${JSON.stringify({ name: "zadaci", type: "http", url: u })}'`,
	},
	{
		id: "gemini",
		label: "Gemini CLI",
		icon: "simple-icons:googlegemini",
		how: "Run this in your terminal.",
		code: (u) => `gemini mcp add --transport http zadaci ${u}`,
	},
	{
		id: "other",
		label: "Other",
		icon: "solar:plug-circle-linear",
		how: "Any app that supports remote MCP servers over HTTP: give it this address. It signs you in with Zadaci the first time.",
		code: (u) => u,
	},
];

/** How to connect each agent: pick yours, copy its setup. */
function ConnectAgent() {
	const q = useQ();
	const [id, setId] = useState(SETUPS[0]?.id);
	const setup = SETUPS.find((s) => s.id === id) ?? SETUPS[0];
	if (!setup) return null;
	const code = setup.code(MCP_URL);
	return (
		<View className="mt-6 gap-3 rounded-2xl border border-border bg-surface p-4">
			<Text className="font-medium text-[14px] text-foreground">
				Connect an agent
			</Text>
			<View
				accessibilityRole="tablist"
				className="flex-row flex-wrap gap-1 self-start rounded-lg p-0.5"
				style={{ backgroundColor: q.surface2 }}
			>
				{SETUPS.map((s) => {
					const on = s.id === id;
					return (
						<Pressable
							key={s.id}
							accessibilityRole="tab"
							accessibilityState={{ selected: on }}
							onPress={() => setId(s.id)}
							className={`h-8 flex-row items-center gap-1.5 rounded-md px-2.5 ${on ? "bg-surface" : ""}`}
						>
							<Icon name={s.icon} size={14} color={on ? undefined : q.text2} />
							<Text
								className="font-medium text-sm text-foreground"
								style={on ? undefined : { color: q.text2 }}
							>
								{s.label}
							</Text>
						</Pressable>
					);
				})}
			</View>
			<Text
				className="font-normal text-sm leading-5"
				style={{ color: q.text2 }}
			>
				{setup.how}
			</Text>
			<ScrollView
				horizontal
				className="rounded-lg border border-border"
				style={{ backgroundColor: q.surface2 }}
				contentContainerClassName="p-3"
			>
				<Text selectable className="font-mono text-[12.5px] text-foreground">
					{code}
				</Text>
			</ScrollView>
			<View className="flex-row">
				<Button
					size="sm"
					variant="secondary"
					onPress={() =>
						copy(
							code,
							setup.id === "claude" || setup.id === "other"
								? "address"
								: "setup",
						)
					}
				>
					<Icon name="solar:copy-linear" size={14} color={q.text2} />
					<Button.Label>Copy</Button.Label>
				</Button>
			</View>
		</View>
	);
}

type Consent = { id: string; clientId: string; createdAt: string };

/** The website's auth API as the signed-in person (the session cookie rides along). */
async function authFetch(path: string, init?: RequestInit) {
	return fetch(`${SITE_URL}/api/auth${path}`, {
		...init,
		credentials: "omit",
		headers: {
			...init?.headers,
			cookie: await authClient.getCookie(),
		},
	});
}

/** The apps you've let in, each with the name it registered. */
async function connectedApps() {
	const res = await authFetch("/oauth2/get-consents");
	const list = res.ok ? ((await res.json()) as Consent[]) : [];
	return Promise.all(
		list.map(async (c) => {
			const r = await authFetch(
				`/oauth2/public-client?client_id=${encodeURIComponent(c.clientId)}`,
			);
			const info = r.ok
				? ((await r.json()) as { client_name?: string; logo_uri?: string })
				: {};
			// the logo it registered: https only, as on the website
			const logo = info.logo_uri?.startsWith("https://") ? info.logo_uri : null;
			return { ...c, name: info.client_name || "An app", logo };
		}),
	);
}

/** AI agents (Claude Code, Cursor…) you let use Zadaci as you, through its MCP server, and GitHub. */
function ConnectedApps() {
	const q = useQ();
	const [apps, setApps] = useState<Awaited<
		ReturnType<typeof connectedApps>
	> | null>(null);
	const [refreshing, setRefreshing] = useState(false);
	const [leaving, setLeaving] = useState<
		Awaited<ReturnType<typeof connectedApps>>[number] | null
	>(null);
	const load = useCallback(() => connectedApps().then(setApps), []);
	useEffect(() => {
		load().catch(() => setApps([]));
	}, [load]);

	return (
		<>
			<View className="mt-9 flex-row items-start gap-3">
				<View className="flex-1">
					<SettingsHeader
						title="Connected apps"
						lead="GitHub, and AI agents you let use Zadaci as you, with your role in each workspace. Disconnecting stops one at once."
					/>
				</View>
				<Button
					size="sm"
					variant="secondary"
					isDisabled={refreshing}
					onPress={async () => {
						setRefreshing(true);
						await load().catch(() => toast.error("Couldn't refresh the list"));
						setRefreshing(false);
					}}
				>
					{refreshing ? (
						<Spinner size="sm" />
					) : (
						<Icon name="solar:refresh-linear" size={14} color={q.text2} />
					)}
					<Button.Label>Refresh</Button.Label>
				</Button>
			</View>
			<GitHubAccountRow />
			<InvlooAccountRow />
			{apps === null ? (
				<LoadingRow />
			) : apps.length === 0 ? (
				<Text
					className="border-b border-border py-4 font-normal text-sm"
					style={{ color: q.text2 }}
				>
					No AI agents connected yet.
				</Text>
			) : (
				apps.map((a) => (
					<ItemRow
						key={a.id}
						icon={agentIcon(a.name)}
						logo={a.logo}
						name={a.name}
						d={`Connected ${ago(a.createdAt)}`}
					>
						<Button size="sm" variant="secondary" onPress={() => setLeaving(a)}>
							<Button.Label>Disconnect</Button.Label>
						</Button>
					</ItemRow>
				))
			)}
			<ConfirmModal
				open={!!leaving}
				onOpenChange={(o) => !o && setLeaving(null)}
				title={`Disconnect ${leaving?.name ?? "this app"}?`}
				ok="Disconnect"
				danger
				body={`${leaving?.name ?? "It"} stops working with Zadaci right away, even mid-task. What it already did stays, and shows as done by you. To use it again, connect it again (it asks you to approve).`}
				onConfirm={() => {
					const a = leaving;
					if (!a) return;
					return toast
						.promise(
							authFetch("/oauth2/delete-consent", {
								method: "POST",
								headers: { "content-type": "application/json" },
								body: JSON.stringify({ id: a.id }),
							}).then((r) => {
								if (!r.ok) throw new Error("failed");
							}),
							{
								loading: `Disconnecting ${a.name}…`,
								success: `${a.name} disconnected`,
								error: "Couldn't disconnect it",
							},
						)
						.then(load)
						.catch(() => {});
				}}
			/>
			<ConnectAgent />
		</>
	);
}

/** Your GitHub account, connected once for every project. */
function GitHubAccountRow() {
	const q = useQ();
	const onAccent = useThemeColor("accent-foreground");
	const gh = useQuery(GITHUB_ACCOUNT, {});
	const [confirming, setConfirming] = useState(false);
	// not set up on this server (no GitHub OAuth app): nothing to connect
	if (!gh.data?.githubConnectReady) return null;
	const account = gh.data.githubAccount;
	return (
		<ItemRow
			icon="simple-icons:github"
			name="GitHub"
			d={
				account
					? `Connected as @${account.login}. Link a repo from a project's ⋯ → Connect with GitHub.`
					: "Link your projects to repos: pull requests show on tasks, and merging one completes it."
			}
		>
			{account ? (
				<Button
					size="sm"
					variant="secondary"
					onPress={() => setConfirming(true)}
				>
					<Button.Label>Disconnect</Button.Label>
				</Button>
			) : (
				<Button
					size="sm"
					onPress={() => void connectGitHub().then(() => gh.reload())}
				>
					<Icon name="simple-icons:github" size={14} color={onAccent} />
					<Button.Label>Connect GitHub</Button.Label>
				</Button>
			)}
			{account && (
				<ConfirmModal
					open={confirming}
					onOpenChange={setConfirming}
					title="Disconnect GitHub?"
					ok="Disconnect"
					danger
					body={
						<>
							{
								"We delete your GitHub access here and revoke Zadaci on GitHub. To link a repo again, you connect again.\n\n"
							}
							{account.linkedProjects.length > 0 ? (
								<>
									{
										"These projects get unlinked and their webhooks removed from the repos, so new pull requests stop showing on tasks. The ones already on tasks stay.\n"
									}
									{account.linkedProjects.map((l) => (
										<Text key={`${l.title}:${l.repo}`}>
											{"\n• "}
											<Text className="font-semibold text-foreground">
												{l.title}
											</Text>
											<Text style={{ color: q.text3 }}> → {l.repo}</Text>
										</Text>
									))}
								</>
							) : (
								"No projects are linked through your account."
							)}
						</>
					}
					onConfirm={() =>
						toast
							.promise(graphql(DISCONNECT_GITHUB_ACCOUNT, {}), {
								loading: "Disconnecting GitHub…",
								success: "GitHub disconnected",
								error: "Couldn't disconnect it",
							})
							.then(() => gh.reload())
							.catch(() => {})
					}
				/>
			)}
		</ItemRow>
	);
}

/** Your Invloo account, to make draft invoices from a project's tracked time (website's
 * settings/invloo-account.tsx). */
function InvlooAccountRow() {
	const onAccent = useThemeColor("accent-foreground");
	const inv = useQuery(INVLOO_ACCOUNT, {});
	const [confirming, setConfirming] = useState(false);
	// not turned on on this server: nothing to connect
	if (!inv.data?.invlooReady) return null;
	const account = inv.data.invlooAccount;
	const connected = account && !account.needsReconnect;
	return (
		<ItemRow
			icon="invloo"
			name="Invloo"
			d={
				account?.needsReconnect
					? "Invloo turned down the saved sign-in. Connect it again."
					: account
						? `Connected${account.email ? ` as ${account.email}` : ""}. Make a draft invoice from a project's ⋯ → Billing.`
						: "Turn a project's tracked time into a draft invoice in Invloo. You send it from Invloo."
			}
		>
			{!connected && (
				<Button
					size="sm"
					onPress={() => void connectInvloo().then(() => inv.reload())}
				>
					<Icon name="solar:link-linear" size={14} color={onAccent} />
					<Button.Label>
						{account ? "Reconnect Invloo" : "Connect Invloo"}
					</Button.Label>
				</Button>
			)}
			{/* also when a reconnect is needed: forgetting it never needs Invloo's say-so */}
			{account && (
				<Button
					size="sm"
					variant="secondary"
					onPress={() => setConfirming(true)}
				>
					<Button.Label>Disconnect</Button.Label>
				</Button>
			)}
			<ConfirmModal
				open={confirming}
				onOpenChange={setConfirming}
				title="Disconnect Invloo?"
				ok="Disconnect"
				danger
				body="We delete your Invloo access here and revoke Zadaci at Invloo. Draft invoices you made stay in Invloo, and their links stay on your projects."
				onConfirm={() =>
					toast
						.promise(
							// gone from the screen at once; back, with the toast, if the server refuses
							inv.change(
								() => graphql(DISCONNECT_INVLOO, {}),
								(d) => {
									d.invlooAccount = null;
								},
							),
							{
								loading: "Disconnecting Invloo…",
								success: "Invloo disconnected",
								error: "Couldn't disconnect it",
							},
						)
						.catch(() => {})
				}
			/>
		</ItemRow>
	);
}

function RecoveryCodes({ codes }: { codes: string[] }) {
	const q = useQ();
	return (
		<View className="gap-2.5">
			<View
				className="flex-row flex-wrap gap-x-7 gap-y-1.5 rounded-lg border border-border p-3.5"
				style={{ backgroundColor: q.surface2 }}
			>
				{codes.map((c) => (
					<Text
						key={c}
						selectable
						className="w-[42%] font-mono text-[12.5px] text-foreground"
					>
						{c}
					</Text>
				))}
			</View>
			<View className="flex-row">
				<Button
					size="sm"
					variant="secondary"
					onPress={() => copy(codes.join("\n"), "recovery codes")}
				>
					<Icon name="solar:copy-linear" size={13} color={q.text2} />
					<Button.Label>Copy</Button.Label>
				</Button>
			</View>
		</View>
	);
}

export function TwoFactorSection({ title }: { title: string }) {
	const q = useQ();
	const danger = useThemeColor("danger");
	const onAccent = useThemeColor("accent-foreground");
	const session = authClient.useSession();
	const on = !!(
		session.data?.user as { twoFactorEnabled?: boolean } | undefined
	)?.twoFactorEnabled;
	const [setup, setSetup] = useState<{ uri: string; codes: string[] } | null>(
		null,
	);
	const [codes, setCodes] = useState<string[] | null>(null);
	const [code, setCode] = useState("");
	const [err, setErr] = useState("");
	const [busy, setBusy] = useState(false);
	const [confirm, setConfirm] = useState(false);
	const [showKey, setShowKey] = useState(false);
	// the session holds twoFactorEnabled: read it again after turning it on or off
	const refresh = () => session.refetch();

	async function start() {
		setBusy(true);
		const data = await toast
			.promise(
				unwrap(authClient.twoFactor.enable({ method: "totp" } as never)).then(
					(d) => {
						const res = d as {
							method?: string;
							totpURI: string;
							backupCodes: string[];
						};
						if (res?.method && res.method !== "totp")
							throw new Error("Unexpected setup method");
						return res;
					},
				),
				{
					loading: "Starting setup…",
					success: "Add the key to your authenticator app",
					error: "Couldn't start setup",
				},
			)
			.catch(() => null);
		setBusy(false);
		if (!data) return;
		setErr("");
		setCode("");
		setShowKey(false);
		setSetup({ uri: data.totpURI, codes: data.backupCodes });
	}

	async function verify() {
		if (!/^\d{6}$/.test(code.trim()))
			return setErr("Enter the 6-digit code from your app");
		setBusy(true);
		try {
			await toast.promise(
				unwrap(authClient.twoFactor.verifyTotp({ code: code.trim() })),
				{
					loading: "Verifying code…",
					success: "Two-factor authentication is on",
					error: "That code didn't work",
				},
			);
		} catch {
			return setErr(
				"That code didn't work. Wait for the next one and try again.",
			);
		} finally {
			setBusy(false);
		}
		setCodes(setup?.codes ?? null);
		setSetup(null);
		await refresh();
	}

	const secret = setup ? (/[?&]secret=([^&]+)/.exec(setup.uri)?.[1] ?? "") : "";

	return (
		<>
			<SettingsHeader title={title} lead="Add a second step when signing in." />
			{on ? (
				<>
					<View
						className="mb-6 flex-row items-start gap-3 rounded-xl border p-3.5"
						style={{
							borderColor: `${q.green}55`,
							backgroundColor: `${q.green}14`,
						}}
					>
						<Icon name="solar:shield-check-linear" size={16} color={q.green} />
						<View className="flex-1 gap-0.5">
							<Text className="font-semibold text-sm text-foreground">
								Two-factor authentication is on.
							</Text>
							<Text className="font-normal text-sm" style={{ color: q.text2 }}>
								You'll enter a code from your authenticator app when signing in
								on a new device.
							</Text>
						</View>
					</View>
					<SBlock title="Recovery codes">
						<View className="gap-3 pt-3">
							<Text
								className="font-normal text-sm leading-5"
								style={{ color: q.text2 }}
							>
								Store these somewhere safe. Each code works once.
								{!codes &&
									" Generate a new set if you've used yours or can't find them; the old set stops working."}
							</Text>
							{codes ? (
								<RecoveryCodes codes={codes} />
							) : (
								<View className="flex-row">
									<Button
										variant="secondary"
										onPress={() => {
											toast
												.promise(
													unwrap(
														authClient.twoFactor.generateBackupCodes(
															{} as never,
														),
													),
													{
														loading: "Generating recovery codes…",
														success: "New recovery codes generated",
														error: "Couldn't generate codes",
													},
												)
												.then(
													(data) =>
														data &&
														setCodes(
															(data as { backupCodes: string[] }).backupCodes,
														),
												)
												.catch(() => {});
										}}
									>
										<Button.Label>Generate new recovery codes</Button.Label>
									</Button>
								</View>
							)}
							<View className="mt-1 flex-row">
								<Button variant="ghost" onPress={() => setConfirm(true)}>
									<Button.Label style={{ color: q.red }}>
										Turn off two-factor authentication
									</Button.Label>
								</Button>
							</View>
						</View>
					</SBlock>
				</>
			) : setup ? (
				<View className="gap-4 rounded-2xl border border-border bg-surface p-4">
					<View className="gap-1">
						<Text className="font-semibold text-sm text-foreground">
							1. Add Zadaci to your authenticator app
						</Text>
						<Text
							className="font-normal text-sm leading-5"
							style={{ color: q.text2 }}
						>
							Use 1Password, Authy, or Google Authenticator. On this phone, open
							it straight in your app; on another device, enter the key.
						</Text>
					</View>
					<View className="flex-row flex-wrap gap-2">
						<Button
							size="sm"
							onPress={() =>
								Linking.openURL(setup.uri).catch(() =>
									toast.error("No authenticator app opened it", {
										desc: "Enter the key in your app instead.",
									}),
								)
							}
						>
							<Icon
								name="solar:arrow-right-up-linear"
								size={14}
								color={onAccent}
							/>
							<Button.Label>Open in authenticator app</Button.Label>
						</Button>
						<Button
							size="sm"
							variant="secondary"
							onPress={() => setShowKey(!showKey)}
						>
							<Button.Label>
								{showKey ? "Hide the key" : "Enter the key manually"}
							</Button.Label>
						</Button>
					</View>
					{showKey && (
						<View className="flex-row items-center gap-2">
							<Text
								selectable
								className="flex-1 font-mono text-[12.5px] text-foreground"
							>
								{secret}
							</Text>
							<Pressable
								accessibilityRole="button"
								accessibilityLabel="Copy the key"
								onPress={() => copy(secret, "key")}
								hitSlop={8}
							>
								<Icon name="solar:copy-linear" size={16} color={q.text2} />
							</Pressable>
						</View>
					)}
					<Text className="font-semibold text-sm text-foreground">
						2. Enter the 6-digit code
					</Text>
					<View className="flex-row items-center gap-2">
						<TextInput
							accessibilityLabel="6-digit code"
							keyboardType="number-pad"
							autoComplete="one-time-code"
							textContentType="oneTimeCode"
							maxLength={6}
							placeholder="000000"
							placeholderTextColor={q.text3}
							value={code}
							onChangeText={(v) => {
								setCode(v);
								if (err) setErr("");
							}}
							onSubmitEditing={verify}
							className="h-10 w-[130px] rounded-lg border bg-field px-3 font-mono text-[14px] text-foreground"
							style={{
								...noOutline,
								letterSpacing: 3,
								borderColor: err ? danger : q.borderStrong,
							}}
						/>
						<Button onPress={verify} isDisabled={busy}>
							{busy ? (
								<Spinner color={onAccent} size="sm" />
							) : (
								<Button.Label>Verify</Button.Label>
							)}
						</Button>
						<Button variant="ghost" onPress={() => setSetup(null)}>
							<Button.Label>Cancel</Button.Label>
						</Button>
					</View>
					{!!err && (
						<View
							className="flex-row items-center gap-1"
							accessibilityLiveRegion="polite"
						>
							<Icon
								name="solar:danger-circle-linear"
								size={12}
								color={danger}
							/>
							<Text className="font-normal text-xs text-danger">{err}</Text>
						</View>
					)}
				</View>
			) : (
				<View className="gap-4 rounded-2xl border border-border bg-surface p-4">
					<View className="flex-row items-start gap-3.5">
						<View
							className="size-9 items-center justify-center rounded-[9px]"
							style={{ backgroundColor: `${q.amber}22` }}
						>
							<Icon
								name="solar:shield-warning-linear"
								size={18}
								color={q.amber}
							/>
						</View>
						<View className="flex-1 gap-1">
							<Text className="font-semibold text-sm text-foreground">
								Two-factor authentication is off
							</Text>
							<Text
								className="font-normal text-sm leading-5"
								style={{ color: q.text2 }}
							>
								Optional: ask for a code from an authenticator app each time you
								sign in.
							</Text>
							<View className="mt-2 flex-row">
								<Button onPress={start} isDisabled={busy}>
									{busy ? (
										<Spinner color={onAccent} size="sm" />
									) : (
										<Button.Label>
											Set up two-factor authentication
										</Button.Label>
									)}
								</Button>
							</View>
						</View>
					</View>
					{codes && <RecoveryCodes codes={codes} />}
				</View>
			)}
			<ConfirmModal
				open={confirm}
				onOpenChange={setConfirm}
				title="Turn off two-factor authentication?"
				body="Signing in will no longer ask for a code from your authenticator app."
				ok="Turn off"
				danger
				onConfirm={async () => {
					await toast.promise(
						unwrap(authClient.twoFactor.disable({} as never)),
						{
							loading: "Turning off two-factor…",
							success: "Two-factor authentication is off",
							error: "Couldn't turn it off",
						},
					);
					setCodes(null);
					await refresh();
				}}
			/>
		</>
	);
}
