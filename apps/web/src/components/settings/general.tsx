import { useMutation, useQuery } from "@apollo/client/react";
import { useNavigate } from "@tanstack/react-router";
import { type FormEvent, useRef, useState } from "react";
import { ConfirmModal } from "#/components/q/confirm";
import { WsLogo } from "#/components/q/ws-logo";
import {
	DELETE_WORKSPACE,
	MEMBER_XP,
	SET_WORKSPACE_IMAGE,
	UNLOCK_LOOK,
	type SettingsData,
	UPDATE_PREFERENCES,
	UPDATE_WORKSPACE,
} from "@zadaci/shared/graphql/operations";
import {
	type Appearance,
	setAppearance,
	useAppearance,
} from "#/lib/appearance";
import { CAPACITIES, DEFAULT_CAPACITY } from "@zadaci/shared/lib/workload";
import { can } from "@zadaci/shared/lib/permissions";
import { SHOP_ACCENTS, type AccentItem } from "@zadaci/shared/lib/xp";
import {
	DATE_FMTS,
	formatDate,
	LANGS,
	type Preferences,
	TIME_FMTS,
	WEEK_STARTS,
	WS_COLORS,
} from "@zadaci/shared/lib/preferences";
import { toast } from "#/lib/toast";
import { cn } from "@zadaci/shared/lib/utils";
import { AvatarPicker, RemovablePicture, uploadPicture } from "./picture";
import { SBlock, Select, SettingsHeader, SRow, Swatches, Toggle } from "./ui";
import { useClientValue } from "#/lib/client-value";

export type SectionProps = {
	slug: string;
	me: SettingsData["me"];
	workspace: NonNullable<SettingsData["workspace"]>;
	title: string;
};

/** Saves part of the signed-in user's preferences and confirms with a toast. */
export function usePrefs() {
	const [mutate] = useMutation(UPDATE_PREFERENCES, {
		refetchQueries: ["Settings"],
	});
	return (patch: Preferences, message = "Preference saved") =>
		toast
			.promise(mutate({ variables: { patch } }), {
				loading: "Saving preference…",
				success: message,
				error: "Couldn't save that",
			})
			.then(() => {})
			.catch(() => {});
}

export function WorkspaceSection({ slug, workspace, title }: SectionProps) {
	const navigate = useNavigate();
	const canAdmin = can(workspace.role, "workspaceSettings", workspace.settings);
	const [name, setName] = useState(workspace.name);
	const [url, setUrl] = useState(workspace.slug);
	const host = useClientValue(() => location.host, "");
	const [confirm, setConfirm] = useState(false);
	const [uploading, setUploading] = useState(false);
	const [picking, setPicking] = useState(false);
	const fileRef = useRef<HTMLInputElement>(null);

	const refetch = { refetchQueries: ["Settings", "Shell"] };
	const [updateWorkspace, { loading: saving }] = useMutation(
		UPDATE_WORKSPACE,
		refetch,
	);
	const [deleteWorkspace] = useMutation(DELETE_WORKSPACE);
	const [setImage] = useMutation(SET_WORKSPACE_IMAGE, refetch);

	async function save(event: FormEvent) {
		event.preventDefault();
		const n = name.trim();
		const u = url
			.trim()
			.toLowerCase()
			.replace(/[^a-z0-9-]+/g, "-");
		if (!n) return toast.error("Workspace name can't be empty");
		try {
			const { data } = await toast.promise(
				updateWorkspace({
					variables: { slug, input: { name: n, slug: u || slug } },
				}),
				{
					loading: "Saving workspace…",
					success: "Workspace settings saved",
					error: "Couldn't save workspace",
				},
			);
			if (data && data.updateWorkspace.slug !== slug) {
				navigate({
					to: "/w/$slug/settings",
					params: { slug: data.updateWorkspace.slug },
					search: { sec: "workspace" },
					replace: true,
				});
			}
		} catch {
			// the toast already shows why
		}
	}

	async function upload(file: File) {
		setUploading(true);
		try {
			const url = await uploadPicture(file, "workspace", slug);
			await setImage({ variables: { slug, imageUrl: url } });
			toast.success("Workspace icon updated");
		} catch (error) {
			toast.error("Couldn't upload that image", {
				desc: (error as Error).message,
			});
		} finally {
			setUploading(false);
			if (fileRef.current) fileRef.current.value = "";
		}
	}

	return (
		<>
			<SettingsHeader
				title={title}
				lead="Your workspace name, address, and identity."
			/>
			<form onSubmit={save}>
				<SBlock first>
					<div className="row" style={{ gap: 14, marginBottom: 18 }}>
						<RemovablePicture
							label="Remove workspace image"
							onRemove={
								canAdmin && workspace.imageUrl
									? () =>
											void toast
												.promise(
													setImage({ variables: { slug, imageUrl: null } }),
													{
														loading: "Removing workspace image…",
														success: "Workspace image removed",
														error: "Couldn't remove the image",
													},
												)
												.catch(() => {})
									: undefined
							}
						>
							<WsLogo workspace={workspace} px={52} />
						</RemovablePicture>
						<div>
							<div className="label" style={{ marginBottom: 6 }}>
								Workspace icon
							</div>
							<div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
								<Swatches
									colors={WS_COLORS}
									value={workspace.color}
									size={22}
									label="Workspace color"
									onPick={(color) => {
										if (!canAdmin) return;
										toast
											.promise(
												updateWorkspace({
													variables: { slug, input: { color } },
												}),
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
									<>
										<input
											ref={fileRef}
											type="file"
											accept="image/png,image/jpeg,image/webp,image/gif"
											className="sr"
											aria-label="Upload workspace image"
											onChange={(e) =>
												e.target.files?.[0] && upload(e.target.files[0])
											}
										/>
										<button
											type="button"
											className={cn(
												"btn btn-secondary btn-sm",
												uploading && "is-loading",
											)}
											onClick={() => fileRef.current?.click()}
											disabled={uploading}
										>
											<span
												className="icon-[solar--gallery-add-linear] size-[13px]"
												aria-hidden="true"
											/>
											Upload image
										</button>
										<button
											type="button"
											className="btn btn-secondary btn-sm"
											onClick={() => setPicking(true)}
										>
											<span
												className="icon-[solar--user-circle-linear] size-[13px]"
												aria-hidden="true"
											/>
											Choose avatar
										</button>
									</>
								)}
							</div>
						</div>
					</div>
					<div className="col" style={{ gap: 14, maxWidth: 440 }}>
						<div className="field">
							<label className="label" htmlFor="ws-name">
								Workspace name
							</label>
							<input
								className="input"
								id="ws-name"
								value={name}
								onChange={(e) => setName(e.target.value)}
								disabled={!canAdmin}
							/>
						</div>
						<div className="field">
							<label className="label" htmlFor="ws-url">
								Workspace URL
							</label>
							<div className="row" style={{ gap: 0 }}>
								<span
									className="input"
									style={{
										width: "auto",
										background: "var(--q-surface-2)",
										borderRight: 0,
										borderRadius: "6px 0 0 6px",
										display: "flex",
										alignItems: "center",
										color: "var(--q-text-2)",
									}}
								>
									{host}/w/
								</span>
								<input
									className="input"
									id="ws-url"
									value={url}
									onChange={(e) => setUrl(e.target.value)}
									style={{ borderRadius: "0 6px 6px 0" }}
									disabled={!canAdmin}
								/>
							</div>
							<span className="hint">
								{canAdmin
									? "Changing the URL will break existing links."
									: "Only owners and admins can change workspace settings."}
							</span>
						</div>
						{canAdmin && (
							<div>
								<button
									type="submit"
									className={cn("btn btn-primary", saving && "is-loading")}
									disabled={saving}
								>
									Save changes
								</button>
							</div>
						)}
					</div>
				</SBlock>
			</form>
			<SBlock title="Playful Zadaci">
				<SRow
					t="Streaks"
					d="A flame on everyone's Home counts the days in a row they finish a task or a focus session, with one day off a week forgiven."
				>
					<Toggle
						checked={Boolean(workspace.settings.streaks)}
						onChange={(streaks) =>
							toast
								.promise(
									updateWorkspace({
										variables: { slug, input: { settings: { streaks } } },
									}),
									{
										loading: "Saving…",
										success: streaks ? "Streaks are on" : "Streaks are off",
										error: "Couldn't save that",
									},
								)
								.catch(() => {})
						}
						label="Streaks"
						disabled={!canAdmin}
					/>
				</SRow>
				<SRow
					t="Badges"
					d="Badges on member pages for real work: a 7-day streak, 100 pomodoros, Inbox zero, Bug squasher and more, with a note when you earn one."
				>
					<Toggle
						checked={Boolean(workspace.settings.badges)}
						onChange={(badges) =>
							toast
								.promise(
									updateWorkspace({
										variables: { slug, input: { settings: { badges } } },
									}),
									{
										loading: "Saving…",
										success: badges ? "Badges are on" : "Badges are off",
										error: "Couldn't save that",
									},
								)
								.catch(() => {})
						}
						label="Badges"
						disabled={!canAdmin}
					/>
				</SRow>
				<SRow
					t="XP and levels"
					d="A level on member pages from finished tasks, focus sessions and unblocking others. A task counts once it has stayed done a day, 100 XP a day at most, no leaderboard."
				>
					<Toggle
						checked={Boolean(workspace.settings.xp)}
						onChange={(xp) =>
							toast
								.promise(
									updateWorkspace({
										variables: { slug, input: { settings: { xp } } },
									}),
									{
										loading: "Saving…",
										success: xp ? "XP is on" : "XP is off",
										error: "Couldn't save that",
									},
								)
								.catch(() => {})
						}
						label="XP and levels"
						disabled={!canAdmin}
					/>
				</SRow>
				<SRow
					t="Team quest"
					d="A goal of tasks to close together each week, with progress on Overview and a cheer in #general when it's reached."
				>
					<Select
						value={String(workspace.settings.quest ?? 0)}
						options={QUEST_GOALS}
						onChange={(v) =>
							toast
								.promise(
									updateWorkspace({
										variables: {
											slug,
											input: { settings: { quest: Number(v) } },
										},
									}),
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
						label="Team quest"
						disabled={!canAdmin}
					/>
				</SRow>
				<SRow
					t="Weekly capacity"
					d="Hours a person can take on each week. Workload on Overview flags anyone whose estimates go over it."
				>
					<Select
						value={String(workspace.settings.capacity ?? DEFAULT_CAPACITY)}
						options={CAPACITIES.map((h) => [String(h), `${h} hours`] as const)}
						onChange={(v) =>
							toast
								.promise(
									updateWorkspace({
										variables: {
											slug,
											input: { settings: { capacity: Number(v) } },
										},
									}),
									{
										loading: "Saving…",
										success: `Capacity: ${v} hours a week`,
										error: "Couldn't save that",
									},
								)
								.catch(() => {})
						}
						label="Weekly capacity"
						disabled={!canAdmin}
					/>
				</SRow>
			</SBlock>
			{can(workspace.role, "deleteWorkspace", workspace.settings) && (
				<SBlock title="Danger zone" danger>
					<SRow
						t="Delete workspace"
						d="Permanently delete this workspace, its projects, tasks, and files. This cannot be undone."
					>
						<button
							type="button"
							className="btn btn-danger-ghost"
							style={{
								border:
									"1px solid color-mix(in srgb,var(--q-red) 35%,transparent)",
							}}
							onClick={() => setConfirm(true)}
						>
							Delete workspace
						</button>
					</SRow>
				</SBlock>
			)}
			<AvatarPicker
				open={picking}
				onOpenChange={setPicking}
				onPick={async (url) => {
					try {
						await toast.promise(
							setImage({ variables: { slug, imageUrl: url } }),
							{
								loading: "Updating workspace icon…",
								success: "Workspace icon updated",
								error: "Couldn't set that avatar",
							},
						);
						setPicking(false);
					} catch {
						// the toast already shows why
					}
				}}
			/>
			<ConfirmModal
				open={confirm}
				onOpenChange={setConfirm}
				title={`Delete ${workspace.name}?`}
				body="Every project, task, file, and comment in this workspace will be permanently deleted for all members."
				ok="Delete workspace"
				danger
				typeName={workspace.name}
				onConfirm={async () => {
					await toast.promise(deleteWorkspace({ variables: { slug } }), {
						loading: `Deleting ${workspace.name}…`,
						success: `${workspace.name} was deleted`,
						error: "Couldn't delete the workspace",
					});
					navigate({ to: "/workspace" });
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
	a: "var(--q-acc-l)",
};
const DARK = {
	bg: "#1D1D1C",
	s: "#151514",
	t: "#ECEAE5",
	b: "#333230",
	a: "var(--q-acc-d)",
};

function ThemePreview({ c }: { c: typeof LIGHT }) {
	return (
		<>
			<div className="s" style={{ background: c.s }}>
				<i style={{ background: c.b, width: "70%" }} />
				<i style={{ background: c.a, width: "55%" }} />
				<i style={{ background: c.b, width: "80%" }} />
				<i style={{ background: c.b, width: "60%" }} />
			</div>
			<div className="m" style={{ background: c.bg }}>
				<i style={{ background: c.t, width: "45%", height: 7 }} />
				<i style={{ background: c.b }} />
				<i style={{ background: c.b, width: "80%" }} />
				<i
					style={{ background: c.a, width: "30%", height: 10, marginTop: 4 }}
				/>
			</div>
		</>
	);
}

/** Team quest goals: tasks to close each week (ZAD-151). */
const QUEST_GOALS = [
	["0", "Off"],
	...[10, 20, 30, 50, 100].map(
		(n) => [String(n), `${n} tasks a week`] as const,
	),
] as const;

const ACCENTS = [
	["orange", "#EA5A32"],
	["indigo", "#4B5BD6"],
	["blue", "#2F6CD4"],
	["violet", "#7348CC"],
	["teal", "#1A7F7A"],
	["rose", "#B93D68"],
	["graphite", "#34332F"],
] as const;

function Seg<K extends string>({
	value,
	options,
	onPick,
}: {
	value: K;
	options: K[];
	onPick: (v: K) => void;
}) {
	return (
		<div className="seg">
			{options.map((k) => (
				<button
					key={k}
					type="button"
					className={value === k ? "on" : ""}
					aria-pressed={value === k}
					onClick={() => onPick(k)}
				>
					{k[0]?.toUpperCase() + k.slice(1)}
				</button>
			))}
		</div>
	);
}

export function AppearanceSection({ slug, workspace, title }: SectionProps) {
	const a = useAppearance();
	const set = (patch: Partial<Appearance>) => setAppearance(patch);
	const memberId = workspace.members.find((m) => m.isMe)?.id ?? "";
	const { data } = useQuery(MEMBER_XP, {
		variables: { slug, memberId },
		skip: !workspace.settings.xp || !memberId,
	});
	const level = data?.workspace?.memberXp;
	const owned = Object.entries(SHOP_ACCENTS)
		.filter(([k]) => level?.unlocks.includes(k))
		.map(([k, v]) => [k, v.colors[0]] as const);
	return (
		<>
			<SettingsHeader
				title={title}
				lead="Customize how Zadaci looks on this device."
			/>
			<SBlock title="Theme" first>
				<div
					className="themecards"
					style={{ marginTop: 12 }}
					role="radiogroup"
					aria-label="Theme"
				>
					{(
						[
							["light", "Light", "icon-[solar--sun-2-linear]"],
							["dark", "Dark", "icon-[solar--moon-linear]"],
							["system", "System", "icon-[solar--monitor-linear]"],
						] as const
					).map(([k, n, icon]) => (
						<label key={k} className={cn("tcard", a.theme === k && "on")}>
							<input
								type="radio"
								className="sr"
								name="theme"
								checked={a.theme === k}
								onChange={() => set({ theme: k })}
							/>
							<div
								className="tprev"
								style={
									k === "system"
										? { gridTemplateColumns: "1fr 1fr", display: "grid" }
										: undefined
								}
							>
								{k === "system" ? (
									<>
										<div
											style={{
												display: "grid",
												gridTemplateColumns: "30% 1fr",
											}}
										>
											<ThemePreview c={LIGHT} />
										</div>
										<div
											style={{
												display: "grid",
												gridTemplateColumns: "30% 1fr",
											}}
										>
											<ThemePreview c={DARK} />
										</div>
									</>
								) : (
									<ThemePreview c={k === "light" ? LIGHT : DARK} />
								)}
							</div>
							<span
								className="row"
								style={{ fontWeight: 500, fontSize: 13, gap: 6 }}
							>
								<span className={cn(icon, "size-3.5")} aria-hidden="true" />
								{n}
								{a.theme === k && (
									<>
										<span className="sp" />
										<span
											className="icon-[solar--check-circle-bold] size-[15px] text-(--q-accent)"
											aria-hidden="true"
										/>
									</>
								)}
							</span>
						</label>
					))}
				</div>
			</SBlock>
			<SBlock title="Accent color">
				<SRow
					t="Accent"
					d="Used for primary buttons, focus rings, and selection."
				>
					<Swatches
						colors={[...ACCENTS, ...owned]}
						value={a.accent}
						onPick={(accent) => set({ accent })}
						label="Accent color"
						checkmark
					/>
				</SRow>
			</SBlock>
			{level && (
				<CoinShop
					slug={slug}
					coins={level.coins}
					owned={level.unlocks}
					onBought={(accent) => set({ accent })}
				/>
			)}
			<SBlock title="Density">
				<SRow t="Sidebar density" d="Compact fits more projects on screen.">
					<Seg
						value={a.side}
						options={["comfortable", "compact"]}
						onPick={(side) => set({ side })}
					/>
				</SRow>
				<SRow
					t="Task display"
					d="Row height in lists and card padding on boards."
				>
					<Seg
						value={a.density}
						options={["comfortable", "compact"]}
						onPick={(density) => set({ density })}
					/>
				</SRow>
				<SRow
					t="Motion"
					d="Reduce animations for drawers, modals, and transitions."
				>
					<Select
						value={a.motion}
						options={[
							["system", "Follow system"],
							["reduce", "Reduce motion"],
						]}
						onChange={(motion) =>
							set({ motion: motion as Appearance["motion"] })
						}
						label="Motion"
					/>
				</SRow>
			</SBlock>
		</>
	);
}

/** Accents bought with coins, while the workspace has XP on (ZAD-150). */
function CoinShop({
	slug,
	coins,
	owned,
	onBought,
}: {
	slug: string;
	coins: number;
	owned: string[];
	onBought: (accent: string) => void;
}) {
	const [buy, { loading }] = useMutation(UNLOCK_LOOK, {
		refetchQueries: ["MemberXp"],
		awaitRefetchQueries: true,
	});
	const left = (Object.keys(SHOP_ACCENTS) as AccentItem[]).filter(
		(k) => !owned.includes(k),
	);
	return (
		<SBlock title="Coin shop">
			<SRow
				t={`${coins} coins`}
				d="Every XP you earn is a coin. Spend them on looks; they never buy anything else."
			/>
			{left.map((k) => {
				const { price, colors } = SHOP_ACCENTS[k];
				return (
					<SRow
						key={k}
						t={k[0].toUpperCase() + k.slice(1)}
						d={`${price} coins`}
					>
						<span className="row" style={{ gap: 10 }}>
							<span
								className="sw"
								style={{ "--c": colors[0] } as React.CSSProperties}
								aria-hidden="true"
							/>
							<button
								type="button"
								className="btn btn-secondary btn-sm"
								disabled={loading || coins < price}
								onClick={() =>
									buy({ variables: { slug, item: k } })
										.then(() => {
											onBought(k);
											toast.success(
												`${k[0].toUpperCase() + k.slice(1)} unlocked`,
											);
										})
										.catch((e: Error) => toast.error(e.message))
								}
							>
								Unlock
							</button>
						</span>
					</SRow>
				);
			})}
		</SBlock>
	);
}

export function LanguageSection({ me, title }: SectionProps) {
	const save = usePrefs();
	const p = me.preferences;
	return (
		<>
			<SettingsHeader title={title} lead="Language and regional formats." />
			<SRow t="Language" d="The language used throughout the interface.">
				<Select
					value={p.lang}
					options={LANGS}
					onChange={(lang) => save({ lang: lang as Preferences["lang"] })}
					label="Language"
				/>
			</SRow>
			<SRow t="Spellcheck" d="Check spelling in descriptions and comments.">
				<Toggle
					checked={p.spell}
					onChange={(spell) => save({ spell })}
					label="Spellcheck"
				/>
			</SRow>
		</>
	);
}

// the server doesn't know the browser's zone; the list is built once, then reused
const SERVER_ZONES: [string, string][] = [["", "Automatic"]];
let zoneList: [string, string][] | undefined;
const timeZones = () =>
	(zoneList ??= [
		["", `Automatic (${Intl.DateTimeFormat().resolvedOptions().timeZone})`],
		...Intl.supportedValuesOf("timeZone").map((z): [string, string] => [
			z,
			z.replace(/_/g, " "),
		]),
	]);

export function DateTimeSection({ me, title }: SectionProps) {
	const save = usePrefs();
	const p = me.preferences;
	const zones = useClientValue(timeZones, SERVER_ZONES);
	const preview = useClientValue(
		() => formatDate(new Date(Date.now() + 8 * 86_400_000), p.dateFmt),
		"",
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
						Preview: <b>{preview}</b>
					</>
				}
			>
				<Select
					value={p.dateFmt}
					options={DATE_FMTS}
					onChange={(dateFmt) =>
						save({ dateFmt: dateFmt as Preferences["dateFmt"] })
					}
					label="Date format"
				/>
			</SRow>
			<SRow t="Start week on" d="Affects calendars and the timeline.">
				<Select
					value={p.weekStart}
					options={WEEK_STARTS}
					onChange={(weekStart) =>
						save({ weekStart: weekStart as Preferences["weekStart"] })
					}
					label="Start week on"
				/>
			</SRow>
			<SRow t="Time format">
				<Select
					value={p.timeFmt}
					options={TIME_FMTS}
					onChange={(timeFmt) =>
						save({ timeFmt: timeFmt as Preferences["timeFmt"] })
					}
					label="Time format"
				/>
			</SRow>
		</>
	);
}
