import * as Clipboard from "expo-clipboard";
import { Directory } from "expo-file-system";
import { Button, Spinner, useThemeColor } from "heroui-native";
import { useEffect, useState } from "react";
import { Platform, Pressable, Text, TextInput, View } from "react-native";
import {
	ACCOUNT_DELETION,
	CALENDAR_FEED,
	DELETE_MY_ACCOUNT,
	TEST_PUSH,
	UPDATE_PREFERENCES,
} from "@zadaci/shared/graphql/operations";
import {
	AVATAR_COLORS,
	DIGEST_HOURS,
	HOME_OPTS,
	hourLabel,
	OPEN_TASKS,
} from "@zadaci/shared/lib/preferences";
import { toast } from "@zadaci/shared/lib/toast";
import { Icon } from "@/icons";
import { graphql } from "@/lib/api";
import { authClient, signOut } from "@/lib/auth";
import { SITE_URL } from "@/lib/config";
import { pickAndUploadPicture } from "@/lib/picture";
import { pushStatus, registerForPush, unregisterPush } from "@/lib/push";
import { useQuery } from "@/lib/query";
import { openOnWebsite } from "@/lib/website";
import { noOutline, useQ } from "@/workspace/task-bits";
import { AvatarPickerSheet } from "./avatar-picker";
import { ConfirmModal } from "./confirm";
import { Picture, type SectionProps, usePrefs } from "./general";
import { SBlock, Select, SettingsHeader, SRow, SToggle, Swatches } from "./ui";

// The website's personal settings (components/settings/personal.tsx): Notifications (Email, Push,
// Mentions, Task assignments), Profile, Preferences and Keyboard shortcuts.

type NotifKey = keyof SectionProps["me"]["preferences"]["notif"];

const NOTIF_SECTIONS: Record<
	string,
	{ lead: string; rows: [NotifKey, string, string?][] }
> = {
	"notif-email": {
		lead: "Choose which emails you receive.",
		rows: [
			["email_mention", "Mentions", "When someone @mentions you."],
			["email_assign", "Assignments", "When a task is assigned to you."],
			["email_comment", "Comments", "On tasks you created or are assigned."],
			[
				"email_digest",
				"Daily digest",
				"A summary of what's unread, every weekday morning.",
			],
			[
				"email_weekly",
				"Weekly recap",
				"Monday morning: tasks you finished, focus time, your streak and new badges.",
			],
		],
	},
	"notif-push": {
		lead: "Notifications on your desktop or phone, even when Zadaci isn't open.",
		rows: [
			["push_mention", "Mentions"],
			["push_assign", "Assignments"],
			["push_comment", "Comments"],
			[
				"push_due",
				"Due date reminders",
				"The day before and the morning a task is due.",
			],
		],
	},
	"notif-mentions": {
		lead: "Decide which mentions reach you.",
		rows: [
			["mention_all", "@mentions in comments and descriptions"],
			[
				"mention_team",
				"@team mentions",
				"When your team is mentioned, e.g. @Product.",
			],
			["mention_ws", "@workspace mentions", "Announcements to everyone."],
		],
	},
	"notif-assign": {
		lead: "Updates about tasks assigned to you.",
		rows: [
			["assign_self", "When I'm assigned a task"],
			["assign_status", "When my task changes status"],
			["assign_over", "When my task is overdue"],
		],
	},
};

const DEVICE: Record<"loading" | "blocked" | "off" | "on", string> = {
	loading: "Checking this phone…",
	blocked:
		"Notifications are blocked for Zadaci on this phone. Allow them in Android's settings (Apps → Zadaci → Notifications), then come back.",
	off: "Push is off on this phone. Turn it on to choose what reaches you here; each browser or phone is turned on separately.",
	on: "This phone gets push notifications for the choices below.",
};

/** The website's "This device" row (push-device.tsx), for this phone. */
function PushDevice() {
	const [state, setState] = useState<keyof typeof DEVICE>("loading");
	const [busy, setBusy] = useState(false);
	useEffect(() => {
		void pushStatus().then(setState);
	}, []);
	const run = (job: () => Promise<unknown>, done: string) => {
		setBusy(true);
		job()
			.then(async () => {
				const now = await pushStatus();
				setState(now);
				if (now === "on" || done.endsWith("off here")) toast.success(done);
				else
					toast.error("Couldn't turn push on", {
						desc: "Allow notifications for Zadaci when Android asks, or in Android's settings.",
					});
			})
			.catch((error: Error) =>
				toast.error("Couldn't change push notifications", {
					desc: error.message,
				}),
			)
			.finally(() => setBusy(false));
	};
	const test = () =>
		graphql(TEST_PUSH, {})
			.then((d) =>
				d.testPush
					? toast.success("Test notification sent", {
							desc: "Not seeing it? Check that Android allows notifications for Zadaci, and that Do not disturb is off.",
						})
					: toast.error("No device got it", {
							desc: "Turn push off and on again here.",
						}),
			)
			.catch((error: Error) =>
				toast.error("Couldn't send a test", { desc: error.message }),
			);
	return (
		<SRow t="This phone" d={DEVICE[state]}>
			{(state === "on" || state === "off") && (
				<View className="flex-row gap-2">
					{state === "on" && (
						<Button
							variant="outline"
							size="sm"
							onPress={test}
							isDisabled={busy}
						>
							<Button.Label>Send a test</Button.Label>
						</Button>
					)}
					<Button
						size="sm"
						variant={state === "on" ? "outline" : "primary"}
						isDisabled={busy}
						onPress={() =>
							state === "on"
								? run(
										() => unregisterPush(true),
										"Push notifications turned off here",
									)
								: run(
										() => registerForPush(true),
										"Push notifications turned on here",
									)
						}
					>
						<Button.Label>
							{state === "on" ? "Turn off" : "Turn on"}
						</Button.Label>
					</Button>
				</View>
			)}
		</SRow>
	);
}

/** Email, Push, Mentions and Task assignments: `sec` is which of the four. */
export function NotificationsSection({
	me,
	title,
	reload,
	sec,
}: SectionProps & { sec: string }) {
	const save = usePrefs(reload);
	const section = NOTIF_SECTIONS[sec];
	if (!section) return null;
	return (
		<>
			<SettingsHeader title={title} lead={section.lead} />
			{sec === "notif-push" && <PushDevice />}
			{section.rows.map(([k, t, d]) => (
				<SToggle
					key={k}
					t={t}
					d={d}
					value={me.preferences.notif[k]}
					onChange={(v) =>
						save({ notif: { [k]: v } }, "Notification preferences saved")
					}
				/>
			))}
			{sec === "notif-email" && (
				<SRow
					t="Morning time"
					d="When the digest and due-date reminders arrive, in your time zone."
				>
					<Select
						value={me.preferences.digestHour}
						options={DIGEST_HOURS.map(([h]) => [
							h,
							hourLabel(Number(h), me.preferences.timeFmt),
						])}
						onChange={(digestHour) =>
							save({ digestHour }, "Morning time saved")
						}
						label="Morning time"
					/>
				</SRow>
			)}
		</>
	);
}

const field =
	"h-11 rounded-lg border border-border bg-field px-3 font-normal text-[14px] text-foreground";

/** How you appear to others: picture, avatar colour, name, title; then your data. */
export function ProfileSection({ me, title, reload }: SectionProps) {
	const q = useQ();
	const danger = useThemeColor("danger");
	const onAccent = useThemeColor("accent-foreground");
	const p = me.preferences;
	const [name, setName] = useState(me.name);
	const [jobTitle, setJobTitle] = useState(p.title);
	const [err, setErr] = useState("");
	const [busy, setBusy] = useState(false);
	const [uploading, setUploading] = useState(false);
	const [picking, setPicking] = useState(false);

	async function submit() {
		const n = name.trim();
		if (!n) return setErr("Enter your name");
		setErr("");
		setBusy(true);
		const run = async () => {
			if (n !== me.name) {
				const { error } = await authClient.updateUser({ name: n });
				if (error) throw new Error(error.message);
			}
			await graphql(UPDATE_PREFERENCES, { patch: { title: jobTitle.trim() } });
			await reload();
		};
		try {
			await toast.promise(run(), {
				loading: "Saving profile…",
				success: "Profile updated",
				error: "Couldn't update your profile",
			});
		} catch {
			// the toast already shows why
		} finally {
			setBusy(false);
		}
	}

	/** Saves your picture (null removes it); the app shows your initials and colour instead. */
	const setPicture = (image: string | null) =>
		toast
			.promise(
				(async () => {
					const { error } = await authClient.updateUser({ image });
					if (error) throw new Error(error.message);
					await reload();
				})(),
				{
					loading: image ? "Saving your picture…" : "Removing your picture…",
					success: image ? "Picture updated" : "Picture removed",
					error: (e) => (e as Error).message,
				},
			)
			.catch(() => {});

	async function upload() {
		setUploading(true);
		try {
			const address = await pickAndUploadPicture("avatar");
			if (address) await setPicture(address);
		} catch (e) {
			toast.error("Couldn't upload that image", { desc: (e as Error).message });
		} finally {
			setUploading(false);
		}
	}

	return (
		<>
			<SettingsHeader
				title={title}
				lead="How you appear to others in the workspace."
			/>
			<SBlock>
				<View className="mb-5 flex-row items-start gap-3.5">
					<View>
						{me.image ? (
							<Picture uri={me.image} size={56} radius={28} />
						) : (
							<View
								className="size-14 items-center justify-center rounded-full"
								style={{ backgroundColor: p.avatarColor }}
							>
								<Text className="font-semibold text-xl text-white">
									{me.name
										.split(/\s+/)
										.map((w) => w[0])
										.join("")
										.slice(0, 2)
										.toUpperCase()}
								</Text>
							</View>
						)}
						{me.image && (
							<Pressable
								accessibilityRole="button"
								accessibilityLabel="Remove your picture"
								onPress={() => void setPicture(null)}
								className="absolute -top-1.5 -right-1.5 size-5 items-center justify-center rounded-full border border-border bg-surface"
							>
								<Icon name="close" size={11} color={q.text2} />
							</Pressable>
						)}
					</View>
					<View className="flex-1 gap-2">
						<View className="flex-row flex-wrap gap-2">
							<Button
								variant="outline"
								size="sm"
								onPress={upload}
								isDisabled={uploading}
							>
								{uploading ? (
									<Spinner size="sm" />
								) : (
									<Icon name="solar:gallery-add-linear" size={13} />
								)}
								<Button.Label>Upload image</Button.Label>
							</Button>
							<Button
								variant="outline"
								size="sm"
								onPress={() => setPicking(true)}
							>
								<Icon name="solar:user-circle-linear" size={13} />
								<Button.Label>Choose avatar</Button.Label>
							</Button>
						</View>
						<Text className="font-medium text-sm text-foreground">
							Avatar color
						</Text>
						<Swatches
							colors={AVATAR_COLORS.map((c) => [c, c] as const)}
							value={p.avatarColor}
							size={22}
							label="Avatar color"
							onPick={(avatarColor) =>
								void toast
									.promise(
										graphql(UPDATE_PREFERENCES, {
											patch: { avatarColor },
										}).then(() => reload()),
										{
											loading: "Saving avatar color…",
											success: "Avatar color updated",
											error: "Couldn't save that",
										},
									)
									.catch(() => {})
							}
						/>
						{me.image && (
							<Text className="font-normal text-sm" style={{ color: q.text3 }}>
								Shown when your Google photo isn't available.
							</Text>
						)}
					</View>
				</View>
				<View className="gap-3.5">
					<View className="gap-1.5">
						<Text className="font-medium text-sm text-foreground">
							Full name
						</Text>
						<TextInput
							accessibilityLabel="Full name"
							value={name}
							onChangeText={setName}
							style={{ ...noOutline, ...(err && { borderColor: danger }) }}
							className={field}
						/>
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
					<View className="gap-1.5">
						<Text className="font-medium text-sm text-foreground">Title</Text>
						<TextInput
							accessibilityLabel="Title"
							value={jobTitle}
							onChangeText={setJobTitle}
							maxLength={100}
							style={noOutline}
							className={field}
						/>
					</View>
					<View className="gap-1.5">
						<Text className="font-medium text-sm text-foreground">Email</Text>
						<TextInput
							accessibilityLabel="Email"
							value={me.email}
							editable={false}
							style={{ ...noOutline, color: q.text3 }}
							className={field}
						/>
						<Text className="font-normal text-sm" style={{ color: q.text3 }}>
							Your sign-in email comes from your Google account.
						</Text>
					</View>
					<View className="flex-row">
						<Button onPress={submit} isDisabled={busy}>
							{busy ? (
								<Spinner color={onAccent} size="sm" />
							) : (
								<Button.Label>Save profile</Button.Label>
							)}
						</Button>
					</View>
				</View>
			</SBlock>
			{picking && (
				<AvatarPickerSheet
					onClose={() => setPicking(false)}
					onPick={async (url) => {
						await setPicture(url);
						setPicking(false);
					}}
				/>
			)}
			<YourData email={me.email} />
		</>
	);
}

/** Download everything that's yours, or delete your account (it explains what happens first). */
/** The website's /api/account/export, fetched as you and saved in a folder you pick. */
async function downloadData() {
	if (Platform.OS === "web") return void openOnWebsite("/api/account/export");
	let dir: Directory;
	try {
		dir = await Directory.pickDirectoryAsync();
	} catch {
		return; // closed the folder picker
	}
	const name = `zadaci-my-data-${new Date().toISOString().slice(0, 10)}.json`;
	await toast
		.promise(
			(async () => {
				const res = await fetch(`${SITE_URL}/api/account/export`, {
					headers: { cookie: await authClient.getCookie() },
				});
				if (!res.ok) throw new Error(await res.text());
				await dir.createFile(name, "application/json").write(await res.text());
			})(),
			{
				loading: "Getting your data…",
				success: `Saved ${name}`,
				error: "Couldn't download your data",
			},
		)
		.catch(() => {});
}

function YourData({ email }: { email: string }) {
	const q = useQ();
	const deletion = useQuery(ACCOUNT_DELETION, {});
	const [confirm, setConfirm] = useState(false);
	const blockers = deletion.data?.accountDeletion.blockers ?? [];
	const solo = deletion.data?.accountDeletion.solo ?? [];
	return (
		<SBlock title="Your data">
			<SRow
				t="Download my data"
				d="Your profile, workspaces, assigned tasks, comments, notes, bookmarks and assistant chats, as one JSON file."
			>
				<View className="flex-row">
					<Button variant="outline" size="sm" onPress={downloadData}>
						<Icon name="solar:download-minimalistic-linear" size={14} />
						<Button.Label>Download</Button.Label>
					</Button>
				</View>
			</SRow>
			<SRow
				t="Delete account"
				d={
					blockers.length
						? `You own ${blockers.map((b) => `“${b}”`).join(", ")} with other people. Make someone else the owner in that workspace's settings, or delete it, first.`
						: "Removes your name, email, photo, sign-ins, private notes and bookmarks, and AI keys and chats. Work you shared stays with your team as “Deleted user”."
				}
			>
				<View className="flex-row">
					<Pressable
						accessibilityRole="button"
						accessibilityState={{ disabled: blockers.length > 0 }}
						disabled={blockers.length > 0}
						onPress={() => setConfirm(true)}
						className="h-8 justify-center rounded-lg px-3"
						style={{
							backgroundColor: q.red,
							opacity: blockers.length ? 0.5 : 1,
						}}
					>
						<Text className="font-medium text-sm text-white">
							Delete account
						</Text>
					</Pressable>
				</View>
			</SRow>
			<ConfirmModal
				open={confirm}
				onOpenChange={setConfirm}
				title="Delete your account?"
				body={`This can't be undone. You'll leave every workspace and be signed out.${
					solo.length
						? ` These workspaces have no one else in them and will be deleted too: ${solo.map((w) => `“${w}”`).join(", ")}.`
						: ""
				} Type your email to confirm.`}
				ok="Delete my account"
				danger
				typeName={email}
				onConfirm={async () => {
					try {
						await graphql(DELETE_MY_ACCOUNT, { email });
						// the app goes back to sign-in once the session is gone
						await signOut();
					} catch (e) {
						toast.error("Couldn't delete the account", {
							desc: (e as Error).message,
						});
					}
				}}
			/>
		</SBlock>
	);
}

/** Personal defaults: the page Zadaci opens on, where tasks open, confirming deletes. */
export function PreferencesSection({ slug, me, title, reload }: SectionProps) {
	const save = usePrefs(reload);
	const p = me.preferences;
	const feed = useQuery(CALENDAR_FEED, { slug }).data?.workspace?.calendarFeed;
	return (
		<>
			<SettingsHeader
				title={title}
				lead="Personal defaults for how you work."
			/>
			<SRow t="Open on launch" d="The page you see when Zadaci opens.">
				<Select
					value={p.home}
					options={HOME_OPTS}
					onChange={(home) => save({ home })}
					label="Open on launch"
				/>
			</SRow>
			<SRow t="Open tasks in" d="Side panel keeps your place in the list.">
				<Select
					value={p.openTasks}
					options={OPEN_TASKS}
					onChange={(openTasks) => save({ openTasks })}
					label="Open tasks in"
				/>
			</SRow>
			<SToggle
				t="Confirm before deleting tasks"
				value={p.confirmDel}
				onChange={(confirmDel) => save({ confirmDel })}
			/>
			<SRow
				t="Calendar feed"
				d="Add this link to Google, Apple or Outlook Calendar (subscribe by URL) to see your open tasks on their due dates. It's private: anyone with it can read those tasks."
			>
				<Button
					variant="outline"
					size="sm"
					isDisabled={!feed}
					onPress={() =>
						feed &&
						void Clipboard.setStringAsync(feed).then(() =>
							toast.success("Link copied"),
						)
					}
				>
					<Button.Label>Copy link</Button.Label>
				</Button>
			</SRow>
		</>
	);
}

// The website's list (shell/command-menu.tsx SHORTCUTS), for a keyboard on the website.
const SHORTCUTS: [string, [string, string[]][]][] = [
	[
		"General",
		[
			["Command menu", ["mod", "K"]],
			["Search", ["/"]],
			["Keyboard shortcuts", ["?"]],
			["Toggle sidebar", ["["]],
			["Toggle dark mode", ["mod", "Shift", "L"]],
			["Open Zad", ["mod", "J"]],
			["Close panel or dialog", ["Esc"]],
			["Undo the last task change", ["mod", "Z"]],
		],
	],
	[
		"Navigate",
		[
			["Go to Home", ["G", "H"]],
			["Go to My Tasks", ["G", "T"]],
			["Go to Projects", ["G", "P"]],
			["Go to Inbox", ["G", "I"]],
			["Go to Calendar", ["G", "C"]],
			["Go to Settings", ["G", "S"]],
		],
	],
	[
		"Command menu",
		[
			["Move selection", ["↑", "↓"]],
			["Run command", ["↵"]],
			["Search mode", ["Tab"]],
		],
	],
];

/** The website's keyboard shortcuts, to look up (mod is ⌘ on a Mac, Ctrl elsewhere). */
export function ShortcutsSection({ title }: { title: string }) {
	const q = useQ();
	return (
		<>
			<SettingsHeader title={title} lead="Move faster with the keyboard." />
			{SHORTCUTS.map(([group, list]) => (
				<SBlock key={group} title={group}>
					{list.map(([name, keys]) => (
						<View
							key={name}
							className="flex-row items-center gap-3 border-b border-border py-2.5"
						>
							<Text className="flex-1 font-normal text-sm text-foreground">
								{name}
							</Text>
							<View className="flex-row items-center gap-1">
								{keys.map((k, i) => (
									<View key={k} className="flex-row items-center gap-1">
										{i > 0 && keys[0] === "G" && (
											<Text
												className="font-normal text-[11px]"
												style={{ color: q.text3 }}
											>
												then
											</Text>
										)}
										<View
											className="min-w-6 items-center rounded-md border border-border px-1.5 py-0.5"
											style={{ backgroundColor: q.surface2 }}
										>
											<Text className="font-mono text-xs text-foreground">
												{k === "mod" ? "Ctrl/⌘" : k}
											</Text>
										</View>
									</View>
								))}
							</View>
						</View>
					))}
				</SBlock>
			))}
		</>
	);
}
