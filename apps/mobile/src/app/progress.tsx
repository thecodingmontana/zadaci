import { router } from "expo-router";
import { Button, Skeleton, useThemeColor } from "heroui-native";
import { useState, type ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import {
	MEMBER_XP,
	MY_BADGES,
	MY_STREAK,
	SETTINGS,
	UNLOCK_LOOK,
} from "@zadaci/shared/graphql/operations";
import { BADGES } from "@zadaci/shared/lib/badges";
import { can } from "@zadaci/shared/lib/permissions";
import { calendarWeeks, localDay, streakNote } from "@zadaci/shared/lib/streak";
import { toast } from "@zadaci/shared/lib/toast";
import {
	DAILY_CAP,
	type LookItem,
	looksOf,
	SHOP_ACCENTS,
	type AccentItem,
	XP_WAYS,
} from "@zadaci/shared/lib/xp";
import { celebrate, useMyLooks } from "@/lib/looks";
import { FrameRing } from "@/workspace/frame";
import { Icon, iconOf, type IconName } from "@/icons";
import { graphql } from "@/lib/api";
import { useQuery } from "@/lib/query";
import { type Accent, currentAccent, setAccent } from "@/lib/theme";
import { useWorkspace } from "@/lib/workspaces";
import { Empty } from "@/workspace/parts";
import { Page, PageHead } from "@/workspace/shell";
import { useQ } from "@/workspace/task-bits";

// Your progress, as the website's (routes/_authed/w/$slug/progress.tsx): the streak pill on Home
// opens it. Each part shows only while the workspace has it on.

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
// every other row is labelled, so the column stays narrow
const LABELLED = new Set(["Mon", "Wed", "Fri", "Sun"]);
const titleCase = (k: string) => k[0]?.toUpperCase() + k.slice(1);
const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;
const fmt = (day: string) =>
	new Date(`${day}T00:00:00`).toLocaleDateString(undefined, {
		weekday: "long",
		month: "short",
		day: "numeric",
	});

export default function Progress() {
	const slug = useWorkspace();
	const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
	const st = useQuery(SETTINGS, slug ? { slug } : null);
	const ws = st.data?.workspace;
	const on = ws?.settings;
	const memberId = ws?.members.find((m) => m.isMe)?.id;
	const sq = useQuery(MY_STREAK, slug && on?.streaks ? { slug, tz } : null);
	const xq = useQuery(
		MEMBER_XP,
		slug && on?.xp && memberId ? { slug, memberId } : null,
	);
	const bq = useQuery(MY_BADGES, slug && on?.badges ? { slug, tz } : null);
	const streak = sq.data?.workspace?.myStreak;
	const level = xq.data?.workspace?.memberXp;
	const badges = bq.data?.workspace?.myBadges;
	const off = on && !on.streaks && !on.xp && !on.badges;
	const admin = ws && can(ws.role, "workspaceSettings", ws.settings);

	return (
		<Page
			title="Your progress"
			back
			refreshing={st.refreshing || sq.refreshing || xq.refreshing}
			onRefresh={() => {
				st.refresh();
				sq.refresh();
				xq.refresh();
				bq.refresh();
			}}
		>
			<PageHead
				title="Your progress"
				sub="What your finished work adds up to. Only you see this page; others see your level and badges on your member page."
			/>
			{off ? (
				<View className="overflow-hidden rounded-2xl border border-border bg-surface">
					<Empty
						icon="solar:flame-linear"
						title="Streaks, XP and badges are off here"
						hint={
							admin
								? "Turn them on for everyone under Playful Zadaci."
								: "A workspace admin can turn them on in Settings."
						}
					/>
					{admin && (
						<View className="items-center pb-6">
							<Button
								size="sm"
								variant="secondary"
								onPress={() =>
									router.push({
										pathname: "/settings/[sec]",
										params: { sec: "workspace" },
									})
								}
							>
								<Button.Label>Open settings</Button.Label>
							</Button>
						</View>
					)}
				</View>
			) : (
				<>
					<View className="flex-row flex-wrap overflow-hidden rounded-2xl border border-border bg-surface">
						{(!on || on.streaks) && (
							<>
								<Stat
									k="Current streak"
									icon="solar:flame-linear"
									v={streak && days(streak.days)}
									d={streak?.activeToday ? "Kept today" : "Not yet today"}
								/>
								<Stat
									k="Best streak"
									icon="solar:cup-star-linear"
									v={streak && days(streak.best)}
									d="In the last year"
								/>
							</>
						)}
						{(!on || on.xp) && (
							<>
								<Stat
									k="Level"
									icon="solar:star-linear"
									v={level && `Level ${level.level}`}
									d={`${level?.xp ?? 0} XP in all`}
								/>
								<Stat
									k="Coins"
									icon="solar:wallet-money-linear"
									v={level && String(level.coins)}
									d="One for every XP"
								/>
							</>
						)}
					</View>
					{(!on || on.streaks) && <StreakPanel streak={streak} tz={tz} />}
					{(!on || on.xp) && <LevelPanel level={level} />}
					{(!on || on.badges) && <BadgesPanel earned={badges} />}
					{(!on || on.xp) && slug && (
						<ShopPanel slug={slug} level={level} buy={xq.change} />
					)}
				</>
			)}
		</Page>
	);
}

function Stat({
	k,
	icon,
	v,
	d,
}: {
	k: string;
	icon: IconName;
	v: string | null | undefined;
	d: string;
}) {
	const q = useQ();
	return (
		<View
			className="w-1/2 gap-1 border-border p-3.5"
			style={{ borderWidth: 0.5 }}
		>
			<View className="flex-row items-center gap-1.5">
				<Icon name={icon} size={14} color={q.text3} />
				<Text className="text-[13px]" style={{ color: q.text2 }}>
					{k}
				</Text>
			</View>
			{v ? (
				<Text className="font-semibold text-[20px] text-foreground">{v}</Text>
			) : (
				<Skeleton className="my-1 h-5 w-16 rounded-md" />
			)}
			{v ? (
				<Text className="text-[12px]" style={{ color: q.text3 }}>
					{d}
				</Text>
			) : (
				<Skeleton className="h-3 w-20 rounded-md" />
			)}
		</View>
	);
}

function Panel({
	title,
	aside,
	children,
}: {
	title: string;
	aside?: ReactNode;
	children: ReactNode;
}) {
	const q = useQ();
	return (
		<View className="gap-3 rounded-2xl border border-border bg-surface p-4">
			<View className="flex-row items-center justify-between gap-3">
				<Text className="font-semibold text-[15px] text-foreground">
					{title}
				</Text>
				{typeof aside === "string" ? (
					<Text className="text-[12px]" style={{ color: q.text3 }}>
						{aside}
					</Text>
				) : (
					aside
				)}
			</View>
			{children}
		</View>
	);
}

function Note({ children }: { children: ReactNode }) {
	const q = useQ();
	return (
		<Text className="text-[13px] leading-[19px]" style={{ color: q.text3 }}>
			{children}
		</Text>
	);
}

type StreakData = {
	days: number;
	activeToday: boolean;
	frozen: string[];
	freezeLeft: boolean;
	best: number;
	recent: string[];
};

function StreakPanel({
	streak,
	tz,
}: {
	streak: StreakData | null | undefined;
	tz: string;
}) {
	const q = useQ();
	const fg = useThemeColor("foreground");
	const today = localDay(tz);
	const weeks = calendarWeeks(today);
	const counted = new Set(streak?.recent);
	const frozen = new Set(streak?.frozen);
	const [picked, pick] = useState<string | null>(null);
	const said = (day: string) =>
		`${fmt(day)}: ${
			counted.has(day)
				? "counted"
				: frozen.has(day)
					? "covered by a freeze"
					: day === today
						? "not yet"
						: "no finished task or focus session"
		}`;
	const fill = (day: string) =>
		counted.has(day) ? q.orange : frozen.has(day) ? q.blue : q.surface2;
	return (
		<Panel title="Streak">
			{streak ? (
				<Text className="text-[13px]" style={{ color: q.text2 }}>
					{streakNote(streak)}
				</Text>
			) : (
				<Skeleton className="h-3 w-56 rounded-md" />
			)}
			<View
				className="flex-row gap-[3px]"
				accessibilityLabel="The last 12 weeks"
			>
				<View className="mr-1 gap-[3px]">
					{WEEKDAYS.map((d) => (
						<View key={d} className="flex-1 justify-center">
							<Text className="text-[10px]" style={{ color: q.text3 }}>
								{LABELLED.has(d) ? d : ""}
							</Text>
						</View>
					))}
				</View>
				{weeks.map((week) => (
					<View key={week[0]} className="flex-1 gap-[3px]">
						{week.map((day) =>
							day > today ? (
								<View key={day} style={{ aspectRatio: 1 }} />
							) : !streak ? (
								<Skeleton
									key={day}
									className="rounded-[3px]"
									style={{ aspectRatio: 1 }}
								/>
							) : (
								<Pressable
									key={day}
									accessibilityRole="button"
									accessibilityLabel={said(day)}
									onPress={() => pick(day)}
									className="rounded-[3px]"
									style={{
										aspectRatio: 1,
										backgroundColor: fill(day),
										borderWidth: day === picked || day === today ? 1.5 : 0,
										borderColor: fg,
									}}
								/>
							),
						)}
					</View>
				))}
			</View>
			{picked && (
				<Text className="text-[13px] text-foreground">{said(picked)}</Text>
			)}
			<View className="flex-row gap-4">
				{(
					[
						[q.orange, "Counted"],
						[q.blue, "Freeze"],
						[q.surface2, "Missed"],
					] as const
				).map(([c, n]) => (
					<View key={n} className="flex-row items-center gap-1.5">
						<View
							className="size-2.5 rounded-[2px]"
							style={{ backgroundColor: c }}
						/>
						<Text className="text-[12px]" style={{ color: q.text2 }}>
							{n}
						</Text>
					</View>
				))}
			</View>
			<Note>
				A day counts when you finish a task or run a focus session to the end.
				One day off a week is forgiven, so a weekend doesn't break it. Tap a day
				to see it.
			</Note>
		</Panel>
	);
}

type LevelData = {
	level: number;
	xp: number;
	from: number;
	to: number;
	coins: number;
	unlocks: string[];
};

function LevelPanel({ level }: { level: LevelData | null | undefined }) {
	const q = useQ();
	const accent = useThemeColor("accent");
	const pct = level
		? Math.round(((level.xp - level.from) / (level.to - level.from)) * 100)
		: 0;
	return (
		<Panel title="Level and XP">
			<View className="gap-2">
				<View className="flex-row items-center justify-between">
					{level ? (
						<Text className="font-semibold text-[14px] text-foreground">
							Level {level.level}
						</Text>
					) : (
						<Skeleton className="h-3.5 w-14 rounded-md" />
					)}
					{level ? (
						<Text className="text-[12px]" style={{ color: q.text3 }}>
							{level.to - level.xp} XP to level {level.level + 1}
						</Text>
					) : (
						<Skeleton className="h-3 w-24 rounded-md" />
					)}
				</View>
				<View
					className="h-2 overflow-hidden rounded-full"
					style={{ backgroundColor: q.surface2 }}
					accessibilityRole="progressbar"
					accessibilityValue={{ min: 0, max: 100, now: pct }}
				>
					<View
						className="h-full rounded-full"
						style={{ width: `${pct}%`, backgroundColor: accent }}
					/>
				</View>
			</View>
			<View>
				{XP_WAYS.map(([what, worth]) => (
					<View key={what} className="gap-0.5 border-t border-border py-2.5">
						<Text className="font-medium text-[14px] text-foreground">
							{what}
						</Text>
						<Text className="text-[13px]" style={{ color: q.text3 }}>
							{worth}
						</Text>
					</View>
				))}
			</View>
			<Note>
				A day earns {DAILY_CAP} XP at most, and subtasks don't count, so there's
				nothing to gain from splitting work up.
			</Note>
		</Panel>
	);
}

function BadgesPanel({
	earned,
}: {
	earned: { id: string; earnedAt: string }[] | null | undefined;
}) {
	const q = useQ();
	const accent = useThemeColor("accent");
	const when = new Map(earned?.map((b) => [b.id, b.earnedAt]));
	return (
		<Panel
			title="Badges"
			aside={
				earned ? (
					`${earned.length} of ${BADGES.length}`
				) : (
					<Skeleton className="h-3 w-10 rounded-md" />
				)
			}
		>
			<View className="gap-2">
				{BADGES.map((b) => {
					const at = when.get(b.id);
					return (
						<View
							key={b.id}
							className="flex-row gap-3 rounded-xl border p-3"
							style={{
								borderColor: at ? `${accent}40` : q.borderStrong,
								borderStyle: at ? "solid" : "dashed",
								backgroundColor: at ? `${accent}0f` : "transparent",
							}}
						>
							<Icon
								name={
									at ? iconOf(b.icon) : "solar:lock-keyhole-minimalistic-linear"
								}
								size={18}
								color={at ? accent : q.text3}
							/>
							<View className="min-w-0 flex-1 gap-0.5">
								<Text className="font-semibold text-[14px] text-foreground">
									{b.name}
								</Text>
								<Text className="text-[13px]" style={{ color: q.text2 }}>
									{b.note}
								</Text>
								{!earned ? (
									<Skeleton className="mt-1 h-3 w-20 rounded-md" />
								) : (
									<Text className="text-[12px]" style={{ color: q.text3 }}>
										{at
											? `Earned ${new Date(at).toLocaleDateString(undefined, {
													month: "short",
													day: "numeric",
													year: "numeric",
												})}`
											: "Not yet"}
									</Text>
								)}
							</View>
						</View>
					);
				})}
			</View>
		</Panel>
	);
}

function ShopPanel({
	slug,
	level,
	buy,
}: {
	slug: string;
	level: LevelData | null | undefined;
	buy: (run: () => Promise<unknown>) => Promise<unknown>;
}) {
	const q = useQ();
	const [, redraw] = useState(0);
	const [busy, setBusy] = useState(false);
	const use = (k: AccentItem) => {
		setAccent(k as Accent);
		redraw((x) => x + 1);
	};
	return (
		<Panel title="Coin shop" aside="Looks only">
			<View>
				{(Object.keys(SHOP_ACCENTS) as AccentItem[]).map((k) => {
					const { price, colors } = SHOP_ACCENTS[k];
					const owned = level?.unlocks.includes(k);
					const inUse = currentAccent() === k;
					return (
						<View
							key={k}
							className="flex-row items-center gap-3 border-t border-border py-2.5"
						>
							<View
								className="size-6 rounded-full"
								style={{ backgroundColor: colors[0] }}
							/>
							<View className="flex-1">
								<Text className="font-medium text-[14px] text-foreground">
									{titleCase(k)} accent
								</Text>
								<Text className="text-[12px]" style={{ color: q.text3 }}>
									{owned ? "Yours" : `${price} coins`}
								</Text>
							</View>
							{!level ? (
								<Skeleton className="h-8 w-16 rounded-lg" />
							) : owned ? (
								<Button
									size="sm"
									variant="secondary"
									isDisabled={inUse}
									onPress={() => use(k)}
								>
									<Button.Label>{inUse ? "In use" : "Use"}</Button.Label>
								</Button>
							) : (
								<Button
									size="sm"
									variant="secondary"
									isDisabled={busy || level.coins < price}
									onPress={() => {
										setBusy(true);
										buy(() => graphql(UNLOCK_LOOK, { slug, item: k }))
											.then(() => {
												use(k);
												toast.success(`${titleCase(k)} unlocked`, {
													desc: "It's your accent now. Switch back any time in Settings.",
												});
											})
											.catch((e: Error) => toast.error(e.message))
											.finally(() => setBusy(false));
									}}
								>
									<Button.Label>Unlock</Button.Label>
								</Button>
							)}
						</View>
					);
				})}
				{LOOK_KINDS.map(([kind, heading]) => (
					<View key={kind} className="mt-3">
						<Text
							className="pb-1 font-semibold text-[13px]"
							style={{ color: q.text2 }}
						>
							{heading}
						</Text>
						{looksOf(kind).map(([k, look]) => (
							<LookRow
								key={k}
								slug={slug}
								level={level}
								item={k}
								look={look}
								buy={buy}
							/>
						))}
					</View>
				))}
			</View>
		</Panel>
	);
}

const LOOK_KINDS = [
	["frame", "Avatar frames"],
	["confetti", "Confetti when you finish a task"],
	["voice", "Zad's voice"],
	["icon", "App icons"],
] as const;
const PREF_OF = {
	frame: "frame",
	confetti: "confetti",
	voice: "voice",
	icon: "appIcon",
} as const;

function LookRow({
	slug,
	level,
	item,
	look,
	buy,
}: {
	slug: string;
	level: LevelData | null | undefined;
	item: LookItem;
	look: ReturnType<typeof looksOf>[number][1];
	buy: (run: () => Promise<unknown>) => Promise<unknown>;
}) {
	const q = useQ();
	const fg = useThemeColor("foreground");
	const { looks, setLook } = useMyLooks();
	const [busy, setBusy] = useState(false);
	const pref = PREF_OF[look.kind];
	const inUse = looks[pref] === item;
	const owned = level?.unlocks.includes(item);
	const use = (on: boolean) =>
		setLook({ [pref]: on ? item : "none" })
			.then(() => {
				if (on && look.kind === "confetti") setTimeout(celebrate, 50);
				if (on && look.kind === "icon")
					toast.success("The icon changes when you leave the app");
			})
			.catch((e: Error) => toast.error(e.message));
	const ring = look.colors ?? [];
	return (
		<View className="flex-row items-center gap-3 border-t border-border py-2.5">
			{look.kind === "frame" ? (
				<FrameRing colors={ring} size={24}>
					<View />
				</FrameRing>
			) : look.kind === "icon" ? (
				<View
					className="size-6 rounded-md"
					style={{ backgroundColor: ring[0] }}
				/>
			) : (
				<View
					className="size-6 items-center justify-center rounded-full"
					style={{ backgroundColor: q.surface2 }}
				>
					{look.kind === "voice" ? (
						<Icon name="solar:chat-round-dots-linear" size={14} color={fg} />
					) : (
						<Text style={{ color: fg, fontSize: 13 }}>
							{look.shapes?.[0] ?? "■"}
						</Text>
					)}
				</View>
			)}
			<View className="flex-1">
				<Text className="font-medium text-[14px] text-foreground">
					{look.name}
				</Text>
				<Text className="text-[12px]" style={{ color: q.text3 }}>
					{owned ? "Yours" : `${look.price} coins`}
				</Text>
			</View>
			{!level ? (
				<Skeleton className="h-8 w-16 rounded-lg" />
			) : owned ? (
				<Button size="sm" variant="secondary" onPress={() => use(!inUse)}>
					<Button.Label>{inUse ? "Stop using" : "Use"}</Button.Label>
				</Button>
			) : (
				<Button
					size="sm"
					variant="secondary"
					isDisabled={busy || level.coins < look.price}
					onPress={() => {
						setBusy(true);
						buy(() => graphql(UNLOCK_LOOK, { slug, item }))
							.then(() => {
								toast.success(`${look.name} unlocked`);
								return use(true);
							})
							.catch((e: Error) => toast.error(e.message))
							.finally(() => setBusy(false));
					}}
				>
					<Button.Label>Unlock</Button.Label>
				</Button>
			)}
		</View>
	);
}
