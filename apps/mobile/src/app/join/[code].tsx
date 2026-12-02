import { router, useLocalSearchParams } from "expo-router";
import { Button, Skeleton, Spinner, useThemeColor } from "heroui-native";
import { useEffect, useState } from "react";
import { Image, Text, View } from "react-native";
import { AuthShell, Fine } from "@/auth-shell";
import {
	DECLINE_INVITE,
	INVITE_PREVIEW,
	JOIN_WORKSPACE,
	type InvitePreview,
} from "@zadaci/shared/graphql/operations";
import { ROLE_LABEL } from "@zadaci/shared/lib/preferences";
import { toast } from "@zadaci/shared/lib/toast";
import { graphql } from "@/lib/api";
import { authClient, signOut } from "@/lib/auth";
import { forgetInvite, rememberInvite } from "@/lib/pending-invite";
import { setWorkspace } from "@/lib/workspaces";

/**
 * Where an invite link lands, as on the website: the workspace and who asked you in, then accept
 * or decline. Signed out, the link is kept and signing in comes back here.
 */
export default function Join() {
	const { code } = useLocalSearchParams<{ code: string }>();
	const { data: session } = authClient.useSession();
	const onAccent = useThemeColor("accent-foreground");
	// undefined: loading; null: expired
	const [invite, setInvite] = useState<InvitePreview | null>();
	const [error, setError] = useState<string | null>(null);
	const [busy, setBusy] = useState<"join" | "decline" | "switch" | null>(null);

	useEffect(() => {
		rememberInvite(code);
		graphql(INVITE_PREVIEW, { code })
			.then((d) => {
				setInvite(d.invitePreview);
				// nothing left to accept: don't bring the link back after the next sign-in
				if (!d.invitePreview || d.invitePreview.joinedSlug) forgetInvite();
			})
			.catch((e: Error) => setError(e.message));
	}, [code]);

	const home = () => router.replace("/");
	const goHome = (
		<Button variant="outline" size="lg" onPress={home}>
			<Button.Label>Go to Zadaci</Button.Label>
		</Button>
	);

	if (error && invite === undefined)
		return (
			<AuthShell
				eyebrow="Workspace invite"
				title="Couldn't open this invite"
				lead={error}
			>
				{goHome}
			</AuthShell>
		);
	// the page shows at once; only the invite's details wait, in place
	if (invite === undefined)
		return (
			<AuthShell eyebrow="Workspace invite" title="You're invited" lead="">
				<Skeleton className="-mt-2 h-4 w-4/5 rounded-md" />
				<View className="flex-row items-center gap-3 rounded-2xl border border-border bg-surface p-4">
					<Skeleton className="size-10 rounded-xl" />
					<View className="flex-1 gap-2">
						<Skeleton className="h-4 w-2/5 rounded-md" />
						<Skeleton className="h-3 w-1/4 rounded-md" />
					</View>
				</View>
				<Button size="lg" isDisabled>
					<Button.Label>Accept and join</Button.Label>
				</Button>
				<Button variant="outline" size="lg" isDisabled>
					<Button.Label>Decline</Button.Label>
				</Button>
			</AuthShell>
		);
	if (!invite)
		return (
			<AuthShell
				eyebrow="Workspace invite"
				title="This invite has expired"
				lead="It was used, withdrawn or is too old. Ask whoever invited you for a new link."
			>
				{goHome}
			</AuthShell>
		);
	const joined = invite.joinedSlug;
	if (joined)
		return (
			<AuthShell
				eyebrow="Workspace invite"
				title={`You're already in ${invite.workspace}`}
				lead="Nothing to accept: the workspace is in your list."
			>
				<Button
					size="lg"
					onPress={() => {
						setWorkspace(joined);
						home();
					}}
				>
					<Button.Label>Open {invite.workspace}</Button.Label>
				</Button>
			</AuthShell>
		);
	if (!invite.forYou)
		return (
			<AuthShell
				eyebrow="Workspace invite"
				title="This invite is for someone else"
				lead={`It was sent to ${invite.email}, and you're signed in as ${session?.user.email}.`}
			>
				<Button
					size="lg"
					isDisabled={busy !== null}
					onPress={async () => {
						setBusy("switch");
						// the invite stays remembered: signing in again lands back here
						const error = await signOut();
						if (error) {
							setBusy(null);
							toast.error("Couldn't sign out", { desc: error });
						}
					}}
				>
					{busy === "switch" ? (
						<Spinner color={onAccent} />
					) : (
						<Button.Label>Sign in as {invite.email}</Button.Label>
					)}
				</Button>
				{goHome}
			</AuthShell>
		);

	const role = ROLE_LABEL[invite.role] ?? "Member";
	async function accept() {
		setBusy("join");
		try {
			const { joinWorkspace } = await graphql(JOIN_WORKSPACE, { code });
			forgetInvite();
			setWorkspace(joinWorkspace.slug);
			toast.success(`You joined ${invite?.workspace}`);
			home();
		} catch (e) {
			setBusy(null);
			toast.error("Couldn't join the workspace", {
				desc: (e as Error).message,
			});
		}
	}
	async function decline() {
		if (!invite) return;
		setBusy("decline");
		try {
			await graphql(DECLINE_INVITE, { code });
			forgetInvite();
			toast.success(`You declined the invite to ${invite.workspace}`);
			home();
		} catch (e) {
			setBusy(null);
			toast.error("Couldn't decline the invite", {
				desc: (e as Error).message,
			});
		}
	}

	return (
		<AuthShell
			eyebrow="Workspace invite"
			title={`Join ${invite.workspace}`}
			lead={
				invite.inviter
					? `${invite.inviter} invited you to join as ${article(role)} ${role}.`
					: `You've been invited to join as ${article(role)} ${role}.`
			}
			footer={<Fine>Signed in as {session?.user.email}</Fine>}
		>
			<View className="flex-row items-center gap-3 rounded-2xl border border-border bg-surface p-4">
				<WorkspaceLogo
					name={invite.workspace}
					color={invite.color}
					imageUrl={invite.imageUrl}
				/>
				<View className="min-w-0 flex-1">
					<Text
						numberOfLines={1}
						className="font-medium text-sm text-foreground"
					>
						{invite.workspace}
					</Text>
					<Text className="font-normal text-sm text-muted">
						{invite.members} {invite.members === 1 ? "member" : "members"}
					</Text>
				</View>
			</View>
			<Button size="lg" onPress={accept} isDisabled={busy !== null}>
				{busy === "join" ? (
					<Spinner color={onAccent} />
				) : (
					<Button.Label>Accept and join</Button.Label>
				)}
			</Button>
			<Button
				variant="outline"
				size="lg"
				onPress={decline}
				isDisabled={busy !== null}
			>
				{busy === "decline" ? (
					<Spinner />
				) : (
					<Button.Label>Decline</Button.Label>
				)}
			</Button>
		</AuthShell>
	);
}

/** The workspace's picture, or its first letter on its colour, as the website's WsLogo. */
function WorkspaceLogo({
	name,
	color,
	imageUrl,
}: {
	name: string;
	color: string | null;
	imageUrl: string | null;
}) {
	if (imageUrl)
		return (
			<Image
				source={{ uri: imageUrl }}
				style={{ width: 40, height: 40, borderRadius: 10 }}
			/>
		);
	return (
		<View
			className="size-10 items-center justify-center rounded-[10px] bg-accent"
			style={color ? { backgroundColor: color } : undefined}
		>
			<Text className="font-semibold text-base text-white">
				{name[0]?.toUpperCase()}
			</Text>
		</View>
	);
}

const article = (word: string) => (/^[aeiou]/i.test(word) ? "an" : "a");
