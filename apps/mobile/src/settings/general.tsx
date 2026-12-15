import { router } from "expo-router";
import { Button, Spinner, Switch, useThemeColor } from "heroui-native";
import { useState } from "react";
import { Image, Pressable, Text, TextInput, View } from "react-native";
import { SvgUri } from "react-native-svg";
import { useUniwind } from "uniwind";
import {
	DELETE_WORKSPACE,
	MEMBER_XP,
	SET_WORKSPACE_IMAGE,
	UNLOCK_LOOK,
	type SettingsData,
	UPDATE_PREFERENCES,
	UPDATE_WORKSPACE,
	WORKSPACES,
} from "@zadaci/shared/graphql/operations";
import { CAPACITIES, DEFAULT_CAPACITY } from "@zadaci/shared/lib/workload";
import { can } from "@zadaci/shared/lib/permissions";
import { SHOP_ACCENTS, type AccentItem } from "@zadaci/shared/lib/xp";
import {
	DATE_FMTS,
	formatDate,
	LANGS,
	TIME_FMTS,
	WEEK_STARTS,
	WS_COLORS,
} from "@zadaci/shared/lib/preferences";
import { toast } from "@zadaci/shared/lib/toast";
import { Icon } from "@/icons";
import { graphql } from "@/lib/api";
import { SITE_URL } from "@/lib/config";
import { pickAndUploadPicture } from "@/lib/picture";
import { useQuery } from "@/lib/query";
import {
	ACCENTS,
	type Accent,
	accentPair,
	currentAccent,
	currentTheme,
	setAccent,
	setTheme,
	type Theme,
} from "@/lib/theme";
import { chooseWorkspace, setWorkspace } from "@/lib/workspaces";
import { noOutline, useQ } from "@/workspace/task-bits";
import { AvatarPickerSheet } from "./avatar-picker";
import { ConfirmModal } from "./confirm";
import { SBlock, Select, SettingsHeader, SRow, SToggle, Swatches } from "./ui";
import { useNow } from "@/lib/now";

// The website's General settings (components/settings/general.tsx): Workspace, Appearance,
// Language, and Date & time.

export type SectionProps = {
	slug: string;
	me: SettingsData["me"];
	workspace: NonNullable<SettingsData["workspace"]>;
	title: string;
	reload: () => Promise<unknown>;
};

/** Saves part of the signed-in person's preferences and confirms with a toast. */
/** Team quest goals: tasks to close each week (the website's QUEST_GOALS). */
const QUEST_GOALS = [
	["0", "Off"],
	...[10, 20, 30, 50, 100].map(
		(n) => [String(n), `${n} tasks a week`] as const,
	),
] as const;

export function usePrefs(reload: () => Promise<unknown>) {
	return (patch: Record<string, unknown>, message = "Preference saved") =>
		toast
			.promise(
				graphql(UPDATE_PREFERENCES, { patch }).then(() => reload()),
				{
					loading: "Saving preference…",
					success: message,
					error: "Couldn't save that",
				},
			)
			.then(() => {})
			.catch(() => {});
}

/** A picture by address: generated avatars are SVG, which Image can't draw. */
export function Picture({
	uri,
	size,
	radius,
}: {
	uri: string;
	size: number;
	radius: number;
}) {
	if (/\/svg(\?|$)/.test(uri))
		return (
			<View
				style={{
					width: size,
					height: size,
					borderRadius: radius,
					overflow: "hidden",
				}}
			>
				<SvgUri uri={uri} width={size} height={size} />
			</View>
		);
	return (
		<Image
			source={{ uri }}
			style={{ width: size, height: size, borderRadius: radius }}
		/>
	);
}

const field =
	"h-11 rounded-lg border border-border bg-field px-3 font-normal text-[14px] text-foreground";

export function WorkspaceSection({
	slug,
	workspace,
	title,
	reload,
}: SectionProps) {
	const q = useQ();
	const onAccent = useThemeColor("accent-foreground");
	const canAdmin = can(workspace.role, "workspaceSettings", workspace.settings);
	const [name, setName] = useState(workspace.name);
	const [url, setUrl] = useState(workspace.slug);
	const [saving, setSaving] = useState(false);
	const [uploading, setUploading] = useState(false);
	const [picking, setPicking] = useState(false);
	const [confirm, setConfirm] = useState(false);
	const setImage = (imageUrl: string | null) =>
		graphql(SET_WORKSPACE_IMAGE, { slug, imageUrl }).then(() => reload());

	async function save() {
		const n = name.trim();
		const u = url
			.trim()
			.toLowerCase()
			.replace(/[^a-z0-9-]+/g, "-");
		if (!n) return toast.error("Workspace name can't be empty");
		setSaving(true);
		try {
			const data = await toast.promise(
				graphql(UPDATE_WORKSPACE, {
					slug,
					input: { name: n, slug: u || slug },
				}),
				{
					loading: "Saving workspace…",
					success: "Workspace settings saved",
					error: "Couldn't save workspace",
				},
			);
			if (data.updateWorkspace.slug !== slug)
				setWorkspace(data.updateWorkspace.slug);
			else await reload();
		} catch {
			// the toast already shows why
		} finally {
			setSaving(false);
		}
	}

	async function upload() {
		setUploading(true);
		try {
			const address = await pickAndUploadPicture("workspace", slug);
			if (address) {
				await setImage(address);
				toast.success("Workspace icon updated");
			}
		} catch (error) {
			toast.error("Couldn't upload that image", {
				desc: (error as Error).message,
			});
		} finally {
			setUploading(false);
		}
	}

	return (
		<>
			<SettingsHeader
				title={title}
				lead="Your workspace name, address, and identity."
			/>
			<SBlock>
				<View className="mb-5 flex-row items-start gap-3.5">
					<View>
						{workspace.imageUrl ? (
							<Picture uri={workspace.imageUrl} size={52} radius={12} />
						) : (
							<View
								className="size-[52px] items-center justify-center rounded-xl"
								style={{ backgroundColor: workspace.color ?? "#ea5a32" }}
							>
								<Text className="font-semibold text-2xl text-white">
									{workspace.name[0]?.toUpperCase()}
								</Text>
							</View>
						)}
						{canAdmin && workspace.imageUrl && (
							<Pressable
								accessibilityRole="button"
								accessibilityLabel="Remove workspace image"
								onPress={() =>
									void toast
										.promise(setImage(null), {
											loading: "Removing workspace image…",
											success: "Workspace image removed",
											error: "Couldn't remove the image",
										})
										.catch(() => {})
								}
								className="absolute -top-1.5 -right-1.5 size-5 items-center justify-center rounded-full border border-border bg-surface"
							>
								<Icon name="close" size={11} color={q.text2} />
							</Pressable>
						)}
					</View>
					<View className="flex-1 gap-2">
						<Text className="font-medium text-sm text-foreground">
							Workspace icon
						</Text>
						<Swatches
							label="Workspace color"
							size={22}
							colors={WS_COLORS.map((c) => [c, c] as const)}
							value={workspace.color}
							onPick={(color) => {
								if (!canAdmin) return;
								toast
									.promise(
										graphql(UPDATE_WORKSPACE, { slug, input: { color } }).then(
											() => reload(),
										),
										{
											loading: "Changing the color…",
											success: "Workspace color updated",
											error: "Couldn't change the color",
										},
									)
									.catch(() => {});
							}}
						/>
						{canAdmin && (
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
						)}
					</View>
				</View>
				<View className="gap-3.5">
					<View className="gap-1.5">
						<Text className="font-medium text-sm text-foreground">
							Workspace name
						</Text>
						<TextInput
							accessibilityLabel="Workspace name"
							value={name}
							onChangeText={setName}
							editable={canAdmin}
							style={noOutline}
							className={field}
						/>
					</View>
					<View className="gap-1.5">
						<Text className="font-medium text-sm text-foreground">
							Workspace URL
						</Text>
						<View className="flex-row">
							<View
								className="h-11 justify-center rounded-l-lg border border-r-0 border-border px-3"
								style={{ backgroundColor: q.surface2 }}
							>
								<Text
									className="font-normal text-[14px]"
									style={{ color: q.text2 }}
								>
									{new URL(SITE_URL).host}/w/
								</Text>
							</View>
							<TextInput
								accessibilityLabel="Workspace URL"
								value={url}
								onChangeText={setUrl}
								editable={canAdmin}
								autoCapitalize="none"
								autoCorrect={false}
								style={noOutline}
								className={`${field} min-w-0 flex-1 rounded-l-none`}
							/>
						</View>
						<Text className="font-normal text-sm" style={{ color: q.text3 }}>
							{canAdmin
								? "Changing the URL will break existing links."
								: "Only owners and admins can change workspace settings."}
						</Text>
					</View>
					{canAdmin && (
						<View className="flex-row">
							<Button onPress={save} isDisabled={saving}>
								{saving ? (
									<Spinner color={onAccent} size="sm" />
								) : (
									<Button.Label>Save changes</Button.Label>
								)}
							</Button>
						</View>
					)}
				</View>
			</SBlock>
			<SBlock title="Playful Zadaci">
				<SToggle
					t="Streaks"
					d="A flame on everyone's Home counts the days in a row they finish a task or a focus session, with one day off a week forgiven."
					value={Boolean(workspace.settings.streaks)}
					onChange={(streaks) =>
						toast
							.promise(
								graphql(UPDATE_WORKSPACE, {
									slug,
									input: { settings: { streaks } },
								}).then(() => reload()),
								{
									loading: "Saving…",
									success: streaks ? "Streaks are on" : "Streaks are off",
									error: "Couldn't save that",
								},
							)
							.catch(() => {})
					}
					disabled={!canAdmin}
				/>
				<SToggle
					t="Badges"
					d="Badges on member pages for real work: a 7-day streak, 100 pomodoros, Inbox zero, Bug squasher and more, with a note when you earn one."
					value={Boolean(workspace.settings.badges)}
					onChange={(badges) =>
						toast
							.promise(
								graphql(UPDATE_WORKSPACE, {
									slug,
									input: { settings: { badges } },
								}).then(() => reload()),
								{
									loading: "Saving…",
									success: badges ? "Badges are on" : "Badges are off",
									error: "Couldn't save that",
								},
							)
							.catch(() => {})
					}
					disabled={!canAdmin}
				/>
				<SToggle
					t="XP and levels"
					d="A level on member pages from finished tasks, focus sessions and unblocking others. A task counts once it has stayed done a day, 100 XP a day at most, no leaderboard."
					value={Boolean(workspace.settings.xp)}
					onChange={(xp) =>
						toast
							.promise(
								graphql(UPDATE_WORKSPACE, {
									slug,
									input: { settings: { xp } },
								}).then(() => reload()),
								{
									loading: "Saving…",
									success: xp ? "XP is on" : "XP is off",
									error: "Couldn't save that",
								},
							)
							.catch(() => {})
					}
					disabled={!canAdmin}
				/>
				<SRow
					t="Team quest"
					d="A goal of tasks to close together each week, with progress on Overview and a cheer in #general when it's reached."
				>
					{canAdmin ? (
						<Select
							value={String(workspace.settings.quest ?? 0)}
							options={QUEST_GOALS}
							label="Team quest"
							onChange={(v) =>
								toast
									.promise(
										graphql(UPDATE_WORKSPACE, {
											slug,
											input: { settings: { quest: Number(v) } },
										}).then(() => reload()),
										{
											loading: "Saving…",
											success: Number(v)
												? `Quest: ${v} tasks a week`
												: "Quest is off",
											error: "Couldn't save that",
										},
									)
									.catch(() => {})
							}
						/>
					) : (
						<Text className="text-sm text-muted">
							{
								QUEST_GOALS.find(
									([k]) => k === String(workspace.settings.quest ?? 0),
								)?.[1]
							}
						</Text>
					)}
				</SRow>
				<SRow
					t="Weekly capacity"
					d="Hours a person can take on each week. Workload on Overview flags anyone whose estimates go over it."
				>
					{canAdmin ? (
						<Select
							value={String(workspace.settings.capacity ?? DEFAULT_CAPACITY)}
							options={CAPACITIES.map(
								(h) => [String(h), `${h} hours`] as const,
							)}
							label="Weekly capacity"
							onChange={(v) =>
								toast
									.promise(
										graphql(UPDATE_WORKSPACE, {
											slug,
											input: { settings: { capacity: Number(v) } },
										}).then(() => reload()),
										{
											loading: "Saving…",
											success: `Capacity: ${v} hours a week`,
											error: "Couldn't save that",
										},
									)
									.catch(() => {})
							}
						/>
					) : (
						<Text className="text-sm text-muted">
							{workspace.settings.capacity ?? DEFAULT_CAPACITY} hours
						</Text>
					)}
				</SRow>
			</SBlock>
			{can(workspace.role, "deleteWorkspace", workspace.settings) && (
				<SBlock title="Danger zone" danger>
					<SRow
						t="Delete workspace"
						d="Permanently delete this workspace, its projects, tasks, and files. This cannot be undone."
					>
						<View className="flex-row">
							<Pressable
								accessibilityRole="button"
								onPress={() => setConfirm(true)}
								className="h-10 justify-center rounded-lg border px-3.5"
								style={{ borderColor: `${q.red}59` }}
							>
								<Text
									className="font-medium text-[14px]"
									style={{ color: q.red }}
								>
									Delete workspace
								</Text>
							</Pressable>
						</View>
					</SRow>
				</SBlock>
			)}
			{picking && (
				<AvatarPickerSheet
					onClose={() => setPicking(false)}
					onPick={async (address) => {
						try {
							await toast.promise(setImage(address), {
								loading: "Updating workspace icon…",
								success: "Workspace icon updated",
								error: "Couldn't set that avatar",
							});
							setPicking(false);
						} catch {
							// the toast already shows why
						}
					}}
				/>
			)}
			<ConfirmModal
				open={confirm}
				onOpenChange={setConfirm}
				title={`Delete ${workspace.name}?`}
				body="Every project, task, file, and comment in this workspace will be permanently deleted for all members."
				ok="Delete workspace"
				danger
				typeName={workspace.name}
				onConfirm={async () => {
					await toast.promise(graphql(DELETE_WORKSPACE, { slug }), {
						loading: `Deleting ${workspace.name}…`,
						success: `${workspace.name} was deleted`,
						error: "Couldn't delete the workspace",
					});
					// on to another workspace, or setting up a new one when it was the last
					const { workspaces } = await graphql(WORKSPACES);
					await chooseWorkspace(workspaces.map((w) => w.slug));
					router.replace("/");
				}}
			/>
		</>
	);
}

const LIGHT = {
	bg: "#FBFAF8",
	s: "#F2F1EE",
	t: "#1D1C1A",
	b: "#E3E1DC",
	a: "#EA5A32",
};
const DARK = {
	bg: "#1D1D1C",
	s: "#151514",
	t: "#ECEAE5",
	b: "#333230",
	a: "#F9845F",
};

function ThemePreview({ c }: { c: typeof LIGHT }) {
	// the chosen accent, in this preview's mode (redrawn with the section as it changes)
	c = { ...c, a: accentPair()[c === DARK ? 1 : 0] };
	const bar = (
		color: string,
		width: `${number}%`,
		height = 5,
		marginTop = 0,
	) => (
		<View
			style={{
				backgroundColor: color,
				width,
				height,
				borderRadius: 3,
				marginTop,
			}}
		/>
	);
	return (
		<View className="flex-1 flex-row">
			<View
				className="gap-1.5 p-2.5"
				style={{ backgroundColor: c.s, width: "30%" }}
			>
				{bar(c.b, "70%")}
				{bar(c.a, "55%")}
				{bar(c.b, "80%")}
				{bar(c.b, "60%")}
			</View>
			<View className="flex-1 gap-1.5 p-3" style={{ backgroundColor: c.bg }}>
				{bar(c.t, "45%", 7)}
				{bar(c.b, "100%")}
				{bar(c.b, "80%")}
				{bar(c.a, "30%", 10, 4)}
			</View>
		</View>
	);
}

export function AppearanceSection({
	title,
	slug,
	memberId,
}: {
	title: string;
	/** null unless the workspace has XP on, for the coin shop */
	slug: string | null;
	memberId: string | null;
}) {
	const q = useQ();
	const xp = useQuery(MEMBER_XP, slug && memberId ? { slug, memberId } : null);
	const level = xp.data?.workspace?.memberXp;
	const accent = useThemeColor("accent");
	const border = useThemeColor("border");
	useUniwind(); // redraw as the theme changes
	const [, redraw] = useState(0);
	const theme = currentTheme();
	const pick = (t: Theme) => {
		setTheme(t);
		redraw((x) => x + 1);
	};
	return (
		<>
			<SettingsHeader
				title={title}
				lead="Customize how Zadaci looks on this device."
			/>
			<SBlock title="Theme">
				<View
					accessibilityRole="radiogroup"
					accessibilityLabel="Theme"
					className="gap-3 pt-4"
				>
					{(
						[
							["light", "Light", "sun"],
							["dark", "Dark", "moon"],
							["system", "System", "solar:monitor-linear"],
						] as const
					).map(([k, n, icon]) => {
						const on = theme === k;
						return (
							<Pressable
								key={k}
								accessibilityRole="radio"
								accessibilityState={{ selected: on }}
								onPress={() => pick(k)}
								className="gap-2.5 rounded-2xl border bg-surface p-2.5"
								style={{
									borderColor: on ? accent : border,
									borderWidth: on ? 1.5 : 1,
								}}
							>
								<View className="h-[84px] flex-row overflow-hidden rounded-lg border border-border">
									{k === "system" ? (
										<>
											<ThemePreview c={LIGHT} />
											<ThemePreview c={DARK} />
										</>
									) : (
										<ThemePreview c={k === "dark" ? DARK : LIGHT} />
									)}
								</View>
								<View className="flex-row items-center gap-2 px-1">
									<Icon name={icon} size={16} color={q.text2} />
									<Text className="flex-1 font-medium text-[14px] text-foreground">
										{n}
									</Text>
									{on && (
										<View
											className="size-[18px] items-center justify-center rounded-full"
											style={{ backgroundColor: accent }}
										>
											<Icon name="tick" size={11} color="#fff" />
										</View>
									)}
								</View>
							</Pressable>
						);
					})}
				</View>
			</SBlock>
			<SBlock title="Accent color">
				<SRow
					t="Accent"
					d="Used for primary buttons, focus rings, and selection."
				>
					<Swatches
						label="Accent color"
						checkmark
						colors={[
							...Object.entries(ACCENTS).map(
								([k, [light]]) => [k, light] as const,
							),
							...Object.entries(SHOP_ACCENTS)
								.filter(([k]) => level?.unlocks.includes(k))
								.map(([k, v]) => [k, v.colors[0]] as const),
						]}
						value={currentAccent()}
						onPick={(k) => {
							setAccent(k as Accent);
							redraw((x) => x + 1);
						}}
					/>
				</SRow>
			</SBlock>
			{slug && level && (
				<SBlock title="Coin shop">
					<SRow
						t={`${level.coins} coins`}
						d="Every XP you earn is a coin. Spend them on looks; they never buy anything else."
					/>
					{(Object.keys(SHOP_ACCENTS) as AccentItem[])
						.filter((k) => !level.unlocks.includes(k))
						.map((k) => {
							const { price, colors } = SHOP_ACCENTS[k];
							const name = k[0].toUpperCase() + k.slice(1);
							return (
								<SRow key={k} t={name} d={`${price} coins`}>
									<View className="flex-row items-center gap-2.5">
										<View
											className="size-6 rounded-full"
											style={{ backgroundColor: colors[0] }}
										/>
										<Button
											size="sm"
											variant="secondary"
											isDisabled={level.coins < price}
											onPress={() =>
												xp
													.change(() => graphql(UNLOCK_LOOK, { slug, item: k }))
													.then(() => {
														setAccent(k);
														redraw((x) => x + 1);
														toast.success(`${name} unlocked`);
													})
													.catch((e: Error) => toast.error(e.message))
											}
										>
											<Button.Label>Unlock</Button.Label>
										</Button>
									</View>
								</SRow>
							);
						})}
				</SBlock>
			)}
		</>
	);
}

export function LanguageSection({ me, title, reload }: SectionProps) {
	const save = usePrefs(reload);
	const p = me.preferences;
	return (
		<>
			<SettingsHeader title={title} lead="Language and regional formats." />
			<SRow t="Language" d="The language used throughout the interface.">
				<Select
					value={p.lang}
					options={LANGS}
					onChange={(lang) => save({ lang })}
					label="Language"
				/>
			</SRow>
			<SRow t="Spellcheck" d="Check spelling in descriptions and comments.">
				<Switch
					isSelected={p.spell}
					onSelectedChange={(spell) => save({ spell })}
				/>
			</SRow>
		</>
	);
}

function timeZones(): [string, string][] {
	const auto = Intl.DateTimeFormat().resolvedOptions().timeZone;
	// every zone where the phone's engine can list them; at least this phone's own otherwise
	const all = (() => {
		try {
			return (
				(
					Intl as { supportedValuesOf?: (k: string) => string[] }
				).supportedValuesOf?.("timeZone") ?? [auto]
			);
		} catch {
			return [auto];
		}
	})();
	return [
		["", `Automatic (${auto})`],
		...all.map((z): [string, string] => [z, z.replace(/_/g, " ")]),
	];
}

export function DateTimeSection({ me, title, reload }: SectionProps) {
	const save = usePrefs(reload);
	const p = me.preferences;
	const [zones] = useState(timeZones);
	const now = useNow();
	const preview = formatDate(
		new Date(now.getTime() + 8 * 86_400_000),
		p.dateFmt,
	);
	return (
		<>
			<SettingsHeader
				title={title}
				lead="How dates and times appear across the workspace."
			/>
			<SRow t="Time zone" d="Used for due dates and reminders.">
				<Select
					value={p.tz}
					options={zones}
					onChange={(tz) => save({ tz })}
					label="Time zone"
				/>
			</SRow>
			<SRow
				t="Date format"
				d={
					<>
						Preview: <Text className="font-semibold">{preview}</Text>
					</>
				}
			>
				<Select
					value={p.dateFmt}
					options={DATE_FMTS}
					onChange={(dateFmt) => save({ dateFmt })}
					label="Date format"
				/>
			</SRow>
			<SRow t="Start week on" d="Affects calendars and the timeline.">
				<Select
					value={p.weekStart}
					options={WEEK_STARTS}
					onChange={(weekStart) => save({ weekStart })}
					label="Start week on"
				/>
			</SRow>
			<SRow t="Time format">
				<Select
					value={p.timeFmt}
					options={TIME_FMTS}
					onChange={(timeFmt) => save({ timeFmt })}
					label="Time format"
				/>
			</SRow>
		</>
	);
}
