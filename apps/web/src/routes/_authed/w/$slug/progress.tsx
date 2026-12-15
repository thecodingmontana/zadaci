import { useMutation, useQuery } from "@apollo/client/react";
import { createFileRoute, Link } from "@tanstack/react-router";
import type { CSSProperties } from "react";
import { Sk } from "#/components/tasks/skeletons";
import {
	MEMBER_XP,
	type MemberLevel,
	MY_BADGES,
	MY_STREAK,
	SETTINGS,
	UNLOCK_LOOK,
} from "@zadaci/shared/graphql/operations";
import { BADGES } from "@zadaci/shared/lib/badges";
import { can } from "@zadaci/shared/lib/permissions";
import { wsTitle } from "@zadaci/shared/lib/seo";
import { calendarWeeks, localDay, streakNote } from "@zadaci/shared/lib/streak";
import {
	DAILY_CAP,
	type LookItem,
	looksOf,
	SHOP_ACCENTS,
	type AccentItem,
	XP_WAYS,
} from "@zadaci/shared/lib/xp";
import { celebrate, useMyLooks, useSetLook } from "#/lib/looks";
import { setAppearance, useAppearance } from "#/lib/appearance";
import { toast } from "#/lib/toast";
import { cn } from "@zadaci/shared/lib/utils";

// Your progress (ZAD-174): the streak chip on Home opens it. Streak, level and XP, coins and
// badges, each shown only while the workspace has it on (Settings → Workspace → Playful Zadaci).

export const Route = createFileRoute("/_authed/w/$slug/progress")({
	head: ({ matches }) => ({ meta: [{ title: wsTitle(matches, "Progress") }] }),
	component: ProgressPage,
});

const tz = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
// every other row is labelled, so the column stays narrow
const LABELLED = new Set(["Mon", "Wed", "Fri", "Sun"]);
const titleCase = (k: string) => k[0]?.toUpperCase() + k.slice(1);
const fmt = (day: string) =>
	new Date(`${day}T00:00:00`).toLocaleDateString(undefined, {
		weekday: "long",
		month: "short",
		day: "numeric",
	});

function ProgressPage() {
	const { slug } = Route.useParams();
	const ws = useQuery(SETTINGS, { variables: { slug } }).data?.workspace;
	const on = ws?.settings;
	const memberId = ws?.members.find((m) => m.isMe)?.id ?? "";
	const streak = useQuery(MY_STREAK, {
		variables: { slug, tz: tz() },
		skip: !on?.streaks,
		fetchPolicy: "cache-and-network",
	}).data?.workspace?.myStreak;
	const level = useQuery(MEMBER_XP, {
		variables: { slug, memberId },
		skip: !on?.xp || !memberId,
		fetchPolicy: "cache-and-network",
	}).data?.workspace?.memberXp;
	const badges = useQuery(MY_BADGES, {
		variables: { slug, tz: tz() },
		skip: !on?.badges,
		fetchPolicy: "cache-and-network",
	}).data?.workspace?.myBadges;
	const off = on && !on.streaks && !on.xp && !on.badges;

	return (
		<div className="page">
			<div className="ph">
				<div>
					<h1>Your progress</h1>
					<p>
						What your finished work adds up to. Only you see this page; others
						see your level and badges on your member page.
					</p>
				</div>
			</div>

			{off ? (
				<div className="panel">
					<div className="empty-state">
						<div className="glyph">
							<span
								className="icon-[solar--flame-linear] size-5"
								aria-hidden="true"
							/>
						</div>
						<h2 className="es-h">Streaks, XP and badges are off here</h2>
						<p>
							{ws && can(ws.role, "workspaceSettings", ws.settings)
								? "Turn them on for everyone under Playful Zadaci."
								: "A workspace admin can turn them on in Settings."}
						</p>
						{ws && can(ws.role, "workspaceSettings", ws.settings) && (
							<Link
								to="/w/$slug/settings"
								params={{ slug }}
								search={{ sec: "workspace" }}
								className="btn btn-secondary btn-sm"
							>
								Open settings
							</Link>
						)}
					</div>
				</div>
			) : (
				<>
					<div className="stats progress-stats">
						<Stat
							k="Current streak"
							icon="icon-[solar--flame-linear]"
							show={!on || on.streaks}
							v={
								streak && `${streak.days} ${streak.days === 1 ? "day" : "days"}`
							}
							d={
								streak
									? streak.activeToday
										? "Kept today"
										: "Not yet today"
									: ""
							}
						/>
						<Stat
							k="Best streak"
							icon="icon-[solar--cup-star-linear]"
							show={!on || on.streaks}
							v={
								streak && `${streak.best} ${streak.best === 1 ? "day" : "days"}`
							}
							d="In the last year"
						/>
						<Stat
							k="Level"
							icon="icon-[solar--star-linear]"
							show={!on || on.xp}
							v={level && `Level ${level.level}`}
							d={level ? `${level.xp} XP in all` : ""}
						/>
						<Stat
							k="Coins"
							icon="icon-[solar--wallet-money-linear]"
							show={!on || on.xp}
							v={level && String(level.coins)}
							d="One for every XP"
						/>
					</div>

					{(!on || on.streaks) && <StreakPanel streak={streak} />}
					{(!on || on.xp) && <LevelPanel level={level} />}
					{(!on || on.badges) && <BadgesPanel earned={badges} />}
					{(!on || on.xp) && <ShopPanel slug={slug} level={level} />}
				</>
			)}
		</div>
	);
}

function Stat({
	k,
	icon,
	v,
	d,
	show,
}: {
	k: string;
	icon: string;
	v: string | null | undefined;
	d: string;
	show: boolean | undefined;
}) {
	if (!show) return null;
	return (
		<div className="stat">
			<span className="k">
				<span className={`${icon} size-4`} aria-hidden="true" />
				{k}
			</span>
			<span className="v">{v ?? <Sk w={70} h={20} />}</span>
			<span className="d">{v ? d : <Sk w={90} h={9} />}</span>
		</div>
	);
}

type StreakData = {
	days: number;
	activeToday: boolean;
	frozen: string[];
	freezeLeft: boolean;
	best: number;
	recent: string[];
} | null;

function StreakPanel({ streak }: { streak: StreakData | undefined }) {
	const today = localDay(tz());
	const weeks = calendarWeeks(today);
	const counted = new Set(streak?.recent);
	const frozen = new Set(streak?.frozen);
	return (
		<section className="panel progress-panel">
			<div className="panel-h">
				<h2>Streak</h2>
				<span className="acts faint">
					{streak ? streakNote(streak) : <Sk w={240} h={9} />}
				</span>
			</div>
			<div className="panel-b">
				<div className="cal-grid" role="group" aria-label="The last 12 weeks">
					<div className="cal-days" aria-hidden="true">
						{WEEKDAYS.map((d) => (
							<span key={d}>{LABELLED.has(d) ? d : ""}</span>
						))}
					</div>
					{weeks.map((week) => (
						<div key={week[0]} className="cal-week">
							{week.map((day) => {
								if (day > today)
									return <span key={day} className="cal-day future" />;
								const said = `${fmt(day)}: ${
									counted.has(day)
										? "counted"
										: frozen.has(day)
											? "covered by a freeze"
											: day === today
												? "not yet"
												: "no finished task or focus session"
								}`;
								return (
									<span
										key={day}
										className={cn(
											"cal-day",
											!streak && "sk",
											counted.has(day) && "on",
											frozen.has(day) && "ice",
											day === today && "today",
										)}
										data-tip={said}
										role="img"
										aria-label={said}
									/>
								);
							})}
						</div>
					))}
				</div>
				<div className="cal-key">
					<span>
						<span className="cal-day on" aria-hidden="true" /> Counted
					</span>
					<span>
						<span className="cal-day ice" aria-hidden="true" /> Freeze
					</span>
					<span>
						<span className="cal-day" aria-hidden="true" /> Missed
					</span>
				</div>
				<p className="progress-note">
					A day counts when you finish a task or run a focus session to the end.
					One day off a week is forgiven, so a weekend doesn't break it.
				</p>
			</div>
		</section>
	);
}

type LevelData = MemberLevel | null;

function LevelPanel({ level }: { level: LevelData | undefined }) {
	const pct = level
		? Math.round(((level.xp - level.from) / (level.to - level.from)) * 100)
		: 0;
	return (
		<section className="panel progress-panel">
			<div className="panel-h">
				<h2>Level and XP</h2>
			</div>
			<div className="panel-b">
				<div className="progress-level">
					<span className="level-n">
						{level ? `Level ${level.level}` : <Sk w={60} h={12} />}
					</span>
					<span
						className="level-bar"
						role="progressbar"
						aria-valuenow={pct}
						aria-valuemin={0}
						aria-valuemax={100}
						aria-label={
							level ? `${pct}% of the way to level ${level.level + 1}` : "Level"
						}
					>
						<span style={{ width: `${pct}%` }} />
					</span>
					<span className="faint num">
						{level ? (
							`${level.to - level.xp} XP to level ${level.level + 1}`
						) : (
							<Sk w={110} h={9} />
						)}
					</span>
				</div>
				<ul className="progress-ways">
					{XP_WAYS.map(([what, worth]) => (
						<li key={what}>
							<span className="what">{what}</span>
							<span className="faint">{worth}</span>
						</li>
					))}
				</ul>
				<p className="progress-note">
					A day earns {DAILY_CAP} XP at most, and subtasks don't count, so
					there's nothing to gain from splitting work up.
				</p>
			</div>
		</section>
	);
}

function BadgesPanel({
	earned,
}: {
	earned: { id: string; earnedAt: string }[] | null | undefined;
}) {
	const when = new Map(earned?.map((b) => [b.id, b.earnedAt]));
	return (
		<section className="panel progress-panel">
			<div className="panel-h">
				<h2>Badges</h2>
				<span className="acts faint">
					{earned ? (
						`${earned.length} of ${BADGES.length}`
					) : (
						<Sk w={40} h={9} />
					)}
				</span>
			</div>
			<div className="panel-b">
				<ul className="badge-grid">
					{BADGES.map((b) => {
						const at = when.get(b.id);
						return (
							<li key={b.id} className={cn("badge-card", at && "earned")}>
								<span
									className={cn(
										at
											? b.icon
											: "icon-[solar--lock-keyhole-minimalistic-linear]",
										"size-5",
									)}
									aria-hidden="true"
								/>
								<div>
									<div className="name">{b.name}</div>
									<div className="note">{b.note}</div>
									<div className="when">
										{!earned ? (
											<Sk w={80} h={9} />
										) : at ? (
											`Earned ${new Date(at).toLocaleDateString(undefined, {
												month: "short",
												day: "numeric",
												year: "numeric",
											})}`
										) : (
											"Not yet"
										)}
									</div>
								</div>
							</li>
						);
					})}
				</ul>
			</div>
		</section>
	);
}

function ShopPanel({
	slug,
	level,
}: {
	slug: string;
	level: LevelData | undefined;
}) {
	const accent = useAppearance().accent;
	const [buy, { loading }] = useMutation(UNLOCK_LOOK, {
		refetchQueries: ["MemberXp"],
		awaitRefetchQueries: true,
	});
	return (
		<section className="panel progress-panel">
			<div className="panel-h">
				<h2>Coin shop</h2>
				<span className="acts faint">
					Looks only, never anything that helps
				</span>
			</div>
			<div className="panel-b">
				<ul className="shop">
					{(Object.keys(SHOP_ACCENTS) as AccentItem[]).map((k) => {
						const { price, colors } = SHOP_ACCENTS[k];
						const owned = level?.unlocks.includes(k);
						return (
							<li key={k}>
								<span
									className="sw"
									style={{ "--c": colors[0] } as CSSProperties}
									aria-hidden="true"
								/>
								<span className="what">{titleCase(k)} accent</span>
								<span className="faint num">
									{owned ? "Yours" : `${price} coins`}
								</span>
								{!level ? (
									<Sk w={64} h={24} r={6} />
								) : owned ? (
									<button
										type="button"
										className="btn btn-secondary btn-sm"
										disabled={accent === k}
										onClick={() => setAppearance({ accent: k })}
									>
										{accent === k ? "In use" : "Use"}
									</button>
								) : (
									<button
										type="button"
										className="btn btn-secondary btn-sm"
										disabled={loading || level.coins < price}
										title={
											level.coins < price
												? `${price - level.coins} more coins`
												: undefined
										}
										onClick={() =>
											buy({ variables: { slug, item: k } })
												.then(() => {
													setAppearance({ accent: k });
													toast.success(`${titleCase(k)} unlocked`, {
														desc: "It's your accent now. Switch back any time in Settings.",
													});
												})
												.catch((e: Error) => toast.error(e.message))
										}
									>
										Unlock
									</button>
								)}
							</li>
						);
					})}
				</ul>
				{LOOK_KINDS.map(([kind, heading, note]) => (
					<div key={kind}>
						<h3 className="shop-h">
							{heading}
							{note && <span className="faint"> · {note}</span>}
						</h3>
						<ul className="shop">
							{looksOf(kind).map(([k, look]) => (
								<LookRow
									key={k}
									slug={slug}
									level={level}
									item={k}
									look={look}
								/>
							))}
						</ul>
					</div>
				))}
			</div>
		</section>
	);
}

const LOOK_KINDS = [
	["frame", "Avatar frames", "others see it on your profile"],
	["confetti", "Confetti when you finish a task", ""],
	["voice", "Zad's voice", ""],
	["icon", "App icons", "in the Android app"],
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
}: {
	slug: string;
	level: LevelData | undefined;
	item: LookItem;
	look: ReturnType<typeof looksOf>[number][1];
}) {
	const mine = useMyLooks();
	const setLook = useSetLook();
	const [buy, { loading }] = useMutation(UNLOCK_LOOK, {
		refetchQueries: ["MemberXp"],
		awaitRefetchQueries: true,
	});
	const pref = PREF_OF[look.kind];
	const inUse = mine[pref] === item;
	const owned = level?.unlocks.includes(item);
	// app icons only change in the Android app; the website just sells them
	const usable = look.kind !== "icon";
	const use = (on: boolean) =>
		setLook({ [pref]: on ? item : "none" })
			.then(() => {
				if (on && look.kind === "confetti") celebrate(item);
			})
			.catch((e: Error) => toast.error(e.message));
	const ring = look.colors ?? [];
	return (
		<li>
			{look.kind === "confetti" || look.kind === "voice" ? (
				<span className="sw shop-glyph" aria-hidden="true">
					{look.kind === "voice" ? (
						<span className="icon-[solar--chat-round-dots-linear] size-4" />
					) : (
						(look.shapes?.[0] ?? "■")
					)}
				</span>
			) : (
				<span
					className="sw"
					style={
						{
							"--c": ring[0],
							background:
								look.kind === "frame"
									? `conic-gradient(${[...ring, ring[0]].join(", ")})`
									: undefined,
						} as CSSProperties
					}
					aria-hidden="true"
				/>
			)}
			<span className="what">{look.name}</span>
			<span className="faint num">
				{owned ? "Yours" : `${look.price} coins`}
			</span>
			{!level ? (
				<Sk w={64} h={24} r={6} />
			) : owned ? (
				usable && (
					<button
						type="button"
						className="btn btn-secondary btn-sm"
						onClick={() => use(!inUse)}
					>
						{inUse ? "Stop using" : "Use"}
					</button>
				)
			) : (
				<button
					type="button"
					className="btn btn-secondary btn-sm"
					disabled={loading || level.coins < look.price}
					title={
						level.coins < look.price
							? `${look.price - level.coins} more coins`
							: undefined
					}
					onClick={() =>
						buy({ variables: { slug, item } })
							.then(() => {
								toast.success(`${look.name} unlocked`);
								if (usable) void use(true);
							})
							.catch((e: Error) => toast.error(e.message))
					}
				>
					Unlock
				</button>
			)}
		</li>
	);
}
