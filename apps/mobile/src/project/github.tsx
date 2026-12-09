import * as Clipboard from "expo-clipboard";
import * as WebBrowser from "expo-web-browser";
import { Button, Spinner, useThemeColor } from "heroui-native";
import { useState } from "react";
import {
	Modal,
	Pressable,
	ScrollView,
	Text,
	TextInput,
	View,
} from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import {
	CONNECT_GITHUB,
	DISCONNECT_GITHUB,
	PROJECT_GITHUB,
	SYNC_GITHUB,
} from "@zadaci/shared/graphql/github-operations";
import { toast } from "@zadaci/shared/lib/toast";
import { Icon } from "@/icons";
import { graphql } from "@/lib/api";
import { connectGitHub } from "@/lib/github";
import { useQuery } from "@/lib/query";
import { SkeletonRows } from "@/workspace/parts";
import { Sheet } from "@/workspace/sheet";
import { noOutline, useQ } from "@/workspace/task-bits";

// Link a project to a GitHub repo, as the website's window (components/projects/github-modal.tsx):
// pull requests that mention a task's key show on it, and merging one completes it.

const copy = (text: string, what: string) =>
	void Clipboard.setStringAsync(text).then(
		() => toast.success(`Copied ${what}`),
		() => toast.error(`Couldn't copy the ${what}`),
	);

export function GitHubSheet({
	slug,
	projectId,
	onClose,
}: {
	slug: string;
	projectId: string;
	onClose: () => void;
}) {
	const q = useQ();
	const onAccent = useThemeColor("accent-foreground");
	const vars = { slug, projectId };
	const gh = useQuery(PROJECT_GITHUB, vars);
	const [repo, setRepo] = useState("");
	const [find, setFind] = useState("");
	const [busy, setBusy] = useState(false);
	const data = gh.data;
	const link = data?.projectGitHub;
	const account = data?.githubAccount;
	const ready = !!data?.githubConnectReady;
	const installUrl = data?.githubAppInstallUrl ?? null;

	const linkRepo = async (name: string) => {
		setBusy(true);
		try {
			await graphql(CONNECT_GITHUB, { ...vars, repo: name });
			await gh.reload();
			setRepo("");
			toast.success(
				account
					? `Linked ${name}. GitHub now sends its pull requests here.`
					: `Linked ${name}`,
			);
		} catch (e) {
			toast.error("Couldn't link the repo", { desc: (e as Error).message });
		} finally {
			setBusy(false);
		}
	};
	const connect = async () => {
		await connectGitHub();
		await gh.reload();
	};
	const install = async () => {
		if (!installUrl) return;
		await WebBrowser.openBrowserAsync(installUrl);
		// back from installing it on more repos: show the new list
		await gh.reload();
	};

	const text = (t: string, faint = false) => (
		<Text
			className="font-normal text-sm leading-5"
			style={{ color: faint ? q.text3 : q.text2 }}
		>
			{t}
		</Text>
	);
	const primary = (label: string, onPress: () => void, github = true) => (
		<Button size="md" onPress={onPress} isDisabled={busy}>
			{github && <Icon name="simple-icons:github" size={15} color={onAccent} />}
			<Button.Label>{label}</Button.Label>
		</Button>
	);

	const repoForm = (
		<View className="gap-2">
			<Text className="font-medium text-sm text-foreground">Which repo?</Text>
			<TextInput
				accessibilityLabel="Repo"
				value={repo}
				onChangeText={setRepo}
				placeholder="octocat/hello-world, or paste its GitHub link"
				placeholderTextColor={q.text3}
				autoCapitalize="none"
				autoCorrect={false}
				style={noOutline}
				className="h-11 rounded-lg border border-border bg-surface px-3 font-normal text-sm text-foreground"
			/>
			<Button
				size="md"
				onPress={() => void linkRepo(repo.trim())}
				isDisabled={busy || !repo.trim()}
			>
				{busy ? (
					<Spinner color={onAccent} />
				) : (
					<Button.Label>Link repo</Button.Label>
				)}
			</Button>
		</View>
	);

	const notLinked = () => {
		if (!ready) return repoForm;
		if (!account || account.needsReconnect)
			return (
				<View className="gap-3">
					{text(
						account
							? `GitHub signed Zadaci out of @${account.login} (the sign-in expired or was revoked). Connect again to pick a repo.`
							: "Connect your GitHub account once, then pick the repo here and we add its webhook for you.",
					)}
					{primary(
						account ? "Reconnect GitHub" : "Connect GitHub",
						() => void connect(),
					)}
					<View className="mt-2 gap-2 border-t border-border pt-3">
						{text("Or set it up by hand:", true)}
						{repoForm}
					</View>
				</View>
			);
		if (installUrl && account.repos.length === 0)
			return (
				<View className="gap-3">
					{text(
						`Connected as @${account.login}, but the Zadaci GitHub App isn't installed on any of your repos yet. Install it on the repos you want (private ones too), then check again.`,
					)}
					{primary("Install the GitHub App", () => void install())}
					<Button
						size="md"
						variant="secondary"
						onPress={() => void gh.reload()}
					>
						<Button.Label>Check again</Button.Label>
					</Button>
				</View>
			);
		const f = find.trim().toLowerCase();
		const repos = account.repos.filter((r) => r.toLowerCase().includes(f));
		return (
			<View className="gap-2">
				<TextInput
					accessibilityLabel="Search your repos"
					value={find}
					onChangeText={setFind}
					placeholder="Search your repos…"
					placeholderTextColor={q.text3}
					autoCapitalize="none"
					autoCorrect={false}
					style={noOutline}
					className="h-11 rounded-lg border border-border bg-surface px-3 font-normal text-sm text-foreground"
				/>
				<ScrollView style={{ maxHeight: 280 }}>
					{repos.length ? (
						repos.map((r) => (
							<Pressable
								key={r}
								accessibilityRole="button"
								accessibilityLabel={`Link ${r}`}
								disabled={busy}
								onPress={() => void linkRepo(r)}
								className="min-h-11 flex-row items-center gap-2.5"
							>
								<Icon name="simple-icons:github" size={14} color={q.text2} />
								<Text
									numberOfLines={1}
									className="flex-1 font-normal text-sm text-foreground"
								>
									{r}
								</Text>
							</Pressable>
						))
					) : (
						<View className="py-3">
							{text(
								installUrl
									? "No repos the app is installed on match."
									: "No repos you admin match.",
								true,
							)}
						</View>
					)}
				</ScrollView>
				{busy && <Spinner />}
				<Text
					className="font-normal text-xs leading-4"
					style={{ color: q.text3 }}
				>
					Connected as @{account.login}.{" "}
					{installUrl
						? "The list shows repos the Zadaci GitHub App is installed on, private ones too. "
						: "The list shows public repos you admin; we add the webhook for you."}
					{installUrl && (
						<Text
							accessibilityRole="link"
							onPress={() => void install()}
							className="font-medium"
							style={{ color: q.text2, textDecorationLine: "underline" }}
						>
							Install it on more repos
						</Text>
					)}
				</Text>
			</View>
		);
	};

	const copyRow = (label: string, value: string) => (
		<View className="gap-1">
			<Text className="font-normal text-xs" style={{ color: q.text3 }}>
				{label}
			</Text>
			<View className="flex-row items-center gap-2">
				<Text
					numberOfLines={1}
					selectable
					className="flex-1 rounded-md bg-default px-2 py-1.5 text-xs text-foreground"
					style={{ fontFamily: "PlexMono-Medium" }}
				>
					{value}
				</Text>
				<Button
					size="sm"
					variant="secondary"
					onPress={() => copy(value, label.toLowerCase())}
				>
					<Button.Label>Copy</Button.Label>
				</Button>
			</View>
		</View>
	);

	const linked = link && (
		<View className="gap-3">
			<View className="flex-row items-center gap-2">
				<Icon name="simple-icons:github" size={16} color={q.text2} />
				<Text
					accessibilityRole="link"
					numberOfLines={1}
					onPress={() =>
						void WebBrowser.openBrowserAsync(`https://github.com/${link.repo}`)
					}
					className="flex-1 font-semibold text-base text-foreground"
				>
					{link.repo}
				</Text>
			</View>
			<View className="flex-row gap-2">
				{link.viaApp && (
					<Button
						size="sm"
						variant="secondary"
						onPress={() =>
							void graphql(SYNC_GITHUB, vars)
								.then(() =>
									toast.success("Syncing with GitHub", {
										desc: "Tasks and issues line up in a minute or so.",
									}),
								)
								.catch((e: Error) =>
									toast.error("Couldn't start the sync", { desc: e.message }),
								)
						}
					>
						<Icon name="solar:refresh-linear" size={14} color={q.text2} />
						<Button.Label>Sync now</Button.Label>
					</Button>
				)}
				<Button
					size="sm"
					variant="danger-soft"
					onPress={() =>
						void toast
							.promise(
								graphql(DISCONNECT_GITHUB, vars).then(() => gh.reload()),
								{
									loading: "Unlinking…",
									success: "Repo unlinked",
									error: "Couldn't unlink it",
								},
							)
							.catch(() => {})
					}
				>
					<Button.Label>Unlink</Button.Label>
				</Button>
			</View>
			{link.boardUrl ? (
				<Pressable
					accessibilityRole="link"
					onPress={() => void WebBrowser.openBrowserAsync(link.boardUrl ?? "")}
					className="flex-row items-center gap-1.5"
				>
					<Icon name="solar:widget-5-linear" size={14} color={q.text2} />
					{text("Its board on GitHub, kept in step with this project")}
				</Pressable>
			) : (
				link.boardError && text(`No GitHub board: ${link.boardError}`, true)
			)}
			{!link.viaApp && (
				<View className="gap-2">
					{text(
						"On GitHub, open the repo's Settings → Webhooks → Add webhook, paste these, set the content type to application/json, and pick Let me select individual events → Pull requests.",
						true,
					)}
					{copyRow("Payload URL", link.webhookUrl)}
					{copyRow("Secret", link.secret)}
				</View>
			)}
			{link.mergesAs ? (
				text(
					`Merges complete tasks as ${link.mergesAs}, who linked the repo.${
						link.viaApp
							? " Unlinking stops its pull requests showing here."
							: account
								? " Unlinking removes the webhook from the repo too."
								: " Linking again makes a new secret."
					}`,
					true,
				)
			) : (
				<Text
					className="font-normal text-xs leading-4"
					style={{ color: q.red }}
				>
					Whoever linked this repo has left, so merges can't complete tasks.
					Unlink it and link it again to complete them as you.
				</Text>
			)}
		</View>
	);

	return (
		<Modal transparent animationType="none" onRequestClose={onClose}>
			<GestureHandlerRootView style={{ flex: 1 }}>
				<Sheet
					title={link ? "GitHub" : "Connect with GitHub"}
					onClose={onClose}
				>
					<ScrollView
						keyboardShouldPersistTaps="handled"
						contentContainerClassName="gap-4 px-4 pb-4"
					>
						{text(
							"Pull requests that mention a task's key (like WEB-12 in the title, or a branch named web-12-login) show on the task, and merging one completes it.",
							true,
						)}
						{!data ? <SkeletonRows rows={2} /> : (linked ?? notLinked())}
					</ScrollView>
				</Sheet>
			</GestureHandlerRootView>
		</Modal>
	);
}
