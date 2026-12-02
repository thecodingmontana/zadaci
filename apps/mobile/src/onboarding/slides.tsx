import { useEffect, useRef, useState } from "react";
import { Image, Text, View } from "react-native";
import Animated, {
	interpolate,
	useAnimatedStyle,
	useReducedMotion,
	useSharedValue,
	withDelay,
	withRepeat,
	withSequence,
	withTiming,
} from "react-native-reanimated";
import { Icon } from "@/icons";
import { ZadaciMark } from "@/logo";
import {
	type ArtProps,
	Card,
	Caret,
	Float,
	Hand,
	moveCursor,
	PHOTO,
	Photo,
	PLAYERS,
	pressCursor,
	TaskCard,
	TRAVEL,
	useBeat,
	useCursor,
	useTyping,
} from "./parts";

// The words are the website's own (apps/web/src/components/home), so the app and the site sell
// Zadaci the same way. Slide 1's headline is its picture, as on the website's hero.
export const SLIDES: {
	title?: string;
	lead: string;
	Art: (props: ArtProps) => React.ReactNode;
}[] = [
	{
		title: "Turning team productivity into a daily habit.",
		lead: "Projects, tasks, notes and chat in one calm workspace. Built for teams, and for the AI agents they work with.",
		Art: HeroArt,
	},
	{
		title: "Move work across the board.",
		lead: "Every project opens in the view you pick: drag cards between status columns, or edit fields right in the table.",
		Art: BoardArt,
	},
	{
		title: "Work that keeps moving forward.",
		lead: "Break a task into subtasks, assign it, @mention someone. They hear about it, and done means done.",
		Art: TaskArt,
	},
	{
		title: "Docs live right next to the work.",
		lead: "Notion-style pages with headings, lists, tables, embeds and covers, written together, live.",
		Art: NotesArt,
	},
	{
		title: "Your team, always in the loop.",
		lead: "Channels, direct messages and threads, plus a chat for any project or task. No more asking where it was.",
		Art: TeamArt,
	},
];

const FRONTEND = { name: "Frontend", color: "#3b82f6" };
const CONTENT = { name: "Content", color: "#db2777" };
const GROWTH = { name: "Growth", color: "#ea580c" };

/**
 * Slide 1, after the website's hero: the team's photos sit still around what they're planning,
 * and their live cursors (Olive, Blackie, Molly) take turns gliding to something and pressing it.
 */
function HeroArt({ index, progress, width }: ArtProps) {
	const tile = Math.min(width * 0.34, 140);
	const s = { index, progress };
	return (
		<View className="flex-1">
			<Float {...s} x={width * 0.07} y={18} rotate={-8} depth={0.5}>
				<Photo source={PHOTO.board} size={tile} />
			</Float>
			<Float {...s} x={width * 0.58} y={4} rotate={7} depth={0.25}>
				<Photo source={PHOTO.desk} size={tile * 0.88} />
			</Float>
			<Float {...s} x={width * 0.05} y={tile + 64} rotate={6} depth={0.35}>
				<Photo source={PHOTO.meeting} size={tile * 0.92} />
			</Float>
			<Float {...s} x={width * 0.55} y={tile + 44} rotate={-6} depth={0.6}>
				<Photo source={PHOTO.whiteboard} size={tile} />
			</Float>
			<Float {...s} x={width * 0.23} y={tile + 6} depth={0.12}>
				<Card className="flex-row items-center gap-3 py-2 pr-2 pl-3">
					<ZadaciMark size={22} />
					<Text className="font-medium text-sm text-foreground">
						Plan the Q3 launch
					</Text>
					<View className="size-7 items-center justify-center rounded-lg bg-accent">
						<Icon name="plus" size={15} color="#fff" />
					</View>
				</Card>
			</Float>
		</View>
	);
}

// the same scatter on every render (the website's seeded() in multiplayer-text.tsx)
function seeded(n: number) {
	const x = Math.sin(n * 12.9898) * 43758.5453;
	return x - Math.floor(x);
}

const MULTIPLAYER = [PLAYERS.olive, PLAYERS.blackie, PLAYERS.molly];
type Box = { x: number; y: number; w: number; h: number };

/**
 * Slide 1's headline, the website's multiplayer hero (components/home/multiplayer-text.tsx): its
 * words sit slightly askew, and on every beat a teammate's cursor travels to a free word, presses
 * it, and the word takes their colour.
 */
export function MultiplayerTitle({
	text,
	active,
}: {
	text: string;
	active: boolean;
}) {
	const reduceMotion = useReducedMotion();
	const words = text.split(" ");
	const boxes = useRef<Box[]>([]);
	const [ready, setReady] = useState(false);
	const [owners, setOwners] = useState<(number | null)[]>(() =>
		words.map(() => null),
	);
	const [pressed, setPressed] = useState<number | null>(null);
	const cursors = [useCursor(30, 96), useCursor(170, 100), useCursor(250, 92)];

	useEffect(() => {
		if (!active || !ready || reduceMotion) return;
		const timers: ReturnType<typeof setTimeout>[] = [];
		const targets: number[] = [];
		let step = 0;
		const tick = () => {
			const p = step % MULTIPLAYER.length;
			let wi = Math.floor(seeded(step * 7.31 + 3) * words.length);
			while (targets.includes(wi) && targets[p] !== wi)
				wi = (wi + 1) % words.length;
			const before = targets[p];
			targets[p] = wi;
			if (before !== undefined)
				setOwners((o) => o.map((v, i) => (i === before && v === p ? null : v)));
			const box = boxes.current[wi];
			if (box)
				moveCursor(
					cursors[p],
					box.x + box.w / 2 - 6 + (seeded(step * 3.7) - 0.5) * 16,
					box.y + box.h - 8,
					(seeded(step * 2.9) - 0.5) * 26,
				);
			timers.push(
				setTimeout(() => {
					pressCursor(cursors[p]);
					setPressed(wi);
					setOwners((o) => o.map((v, i) => (i === wi ? p : v)));
					timers.push(setTimeout(() => setPressed(null), 170));
				}, TRAVEL),
			);
			step += 1;
			timers.push(setTimeout(tick, 1400));
		};
		timers.push(setTimeout(tick, 400));
		return () => timers.forEach(clearTimeout);
		// the cursors' shared values are steady for the screen's life
		// oxlint-disable-next-line react-hooks/exhaustive-deps
	}, [active, ready, reduceMotion, text]);

	return (
		// room under the headline for the cursors' name tags, so they never cover the lead
		<View className="flex-row flex-wrap pb-9">
			{words.map((word, i) => {
				const owner = owners[i];
				const rot = (seeded(i * 1.7 + 13) - 0.5) * 5;
				return (
					<View
						// oxlint-disable-next-line react/no-array-index-key -- words repeat and never reorder
						key={i}
						onLayout={(e) => {
							const { x, y, width, height } = e.nativeEvent.layout;
							boxes.current[i] = { x, y, w: width, h: height };
							if (boxes.current.filter(Boolean).length === words.length)
								setReady(true);
						}}
					>
						<Text
							className={`font-display text-[28px] leading-[34px] ${owner === null ? "text-foreground" : ""}`}
							style={{
								letterSpacing: -1.1,
								// no color key at all when unowned: an undefined one beats the class on Android
								...(owner !== null && { color: MULTIPLAYER[owner].color }),
								transform: [
									{ rotate: `${pressed === i ? rot - 5 : rot}deg` },
									{ scale: pressed === i ? 0.88 : 1 },
								],
							}}
						>
							{word}{" "}
						</Text>
					</View>
				);
			})}
			{MULTIPLAYER.map((player, i) => (
				<Hand key={player.name} player={player} cursor={cursors[i]} />
			))}
		</View>
	);
}

/** Slide 2: Molly grabs a card in To do and drags it to Done, again and again. */
function BoardArt({ index, progress, width, active }: ArtProps) {
	const s = { index, progress };
	const board = Math.min(width - 40, 360);
	const column = (board - 8) / 2;
	const card = column - 16;
	const [landY, setLandY] = useState(120);
	// the moving card's own height: its labels and title wrap differently from phone to phone
	const [cardH, setCardH] = useState(118);
	const move = useSharedValue(0);
	const fade = useSharedValue(1);
	const molly = useCursor(card / 2 + 30, 150);
	const beat = useBeat(active, 4200);

	useEffect(() => {
		if (!active) {
			move.value = 0;
			return;
		}
		// the cursor comes to the card, grabs it, carries it over, lets go, and it all resets
		fade.value = withTiming(1, { duration: 250 });
		move.value = 0;
		moveCursor(molly, card / 2 - 4, 46, -6);
		const t1 = setTimeout(() => {
			pressCursor(molly);
			move.value = withTiming(1, { duration: 1200 });
		}, TRAVEL + 200);
		const t2 = setTimeout(
			() => moveCursor(molly, card / 2 + 40, 150, 8),
			TRAVEL + 1700,
		);
		const t3 = setTimeout(() => {
			fade.value = withTiming(0, { duration: 300 });
		}, 3700);
		return () => [t1, t2, t3].forEach(clearTimeout);
		// oxlint-disable-next-line react-hooks/exhaustive-deps
	}, [beat, active]);

	const travel = useAnimatedStyle(() => ({
		opacity: fade.value,
		transform: [
			{ translateX: interpolate(move.value, [0, 1], [0, column + 8]) },
			{ translateY: interpolate(move.value, [0, 0.5, 1], [0, -16, landY]) },
			{
				rotate: `${interpolate(move.value, [0, 0.15, 0.85, 1], [0, -4, -4, 0])}deg`,
			},
		],
	}));
	// the moved card's place in To do closes up as it goes, so the card under it moves up
	const gap = useAnimatedStyle(() => ({
		height: interpolate(move.value, [0.3, 1], [cardH, 0], "clamp"),
		marginBottom: interpolate(move.value, [0.3, 1], [0, -8], "clamp"),
	}));
	return (
		<View className="flex-1">
			<Float {...s} x={(width - board) / 2} y={6} depth={0.12}>
				<View className="flex-row gap-2" style={{ width: board }}>
					{[
						{ name: "To do", done: false },
						{ name: "Done", done: true },
					].map((col) => (
						<View
							key={col.name}
							className="gap-2 rounded-[10px] bg-surface-secondary p-2"
							style={{ width: column, minHeight: 300 }}
						>
							<View className="flex-row items-center gap-1.5 px-1 py-0.5">
								<View
									className={`size-3 rounded-full border-[1.5px] ${col.done ? "border-[#16a34a] bg-[#16a34a]" : "border-dashed border-muted"}`}
								/>
								<Text className="font-medium text-[13px] text-foreground">
									{col.name}
								</Text>
							</View>
							{col.done ? (
								<View
									onLayout={(e) => setLandY(e.nativeEvent.layout.height + 8)}
								>
									<TaskCard
										title="Pricing page copy"
										taskKey="ZAD-24"
										labels={[CONTENT]}
										comments={3}
										face={1}
									/>
								</View>
							) : (
								<>
									<Animated.View style={gap} />
									<TaskCard
										title="Onboarding emails"
										taskKey="ZAD-31"
										labels={[GROWTH]}
										face={2}
									/>
								</>
							)}
						</View>
					))}
				</View>
			</Float>
			<Float {...s} x={(width - board) / 2 + 8} y={44} depth={0.12}>
				<Animated.View
					style={[{ width: card }, travel]}
					onLayout={(e) => setCardH(Math.ceil(e.nativeEvent.layout.height))}
				>
					<TaskCard
						title="Public changelog page"
						taskKey="ZAD-27"
						labels={[FRONTEND, CONTENT]}
						comments={1}
					/>
					<Hand player={PLAYERS.molly} cursor={molly} />
				</Animated.View>
			</Float>
		</View>
	);
}

const TASK_TITLE = "Ship the new onboarding";

/**
 * Slide 3: the task is typed in, its subtasks tick off one by one, and Blackie marks it done;
 * then it starts over.
 */
function TaskArt({ index, progress, width, active }: ArtProps) {
	const s = { index, progress };
	const card = Math.min(width - 80, 300);
	const typed = useTyping(TASK_TITLE, active, { hold: 4200 });
	const complete = typed.length === TASK_TITLE.length;
	const ticks = useBeat(complete, 650);
	const subtasks = Math.min(2 + ticks, 5);
	const done = complete && subtasks === 5;
	const blackie = useCursor(card + 20, 180);
	useEffect(() => {
		if (!active) return;
		if (complete && !done) moveCursor(blackie, 120, 56, -8);
		else if (done) pressCursor(blackie);
		else moveCursor(blackie, card - 30, 150, 10);
		// oxlint-disable-next-line react-hooks/exhaustive-deps
	}, [active, complete, done]);
	return (
		<View className="flex-1">
			<Float {...s} x={width * 0.58} y={0} rotate={8} depth={0.55}>
				<Photo source={PHOTO.focus} size={width * 0.32} />
			</Float>
			<Float {...s} x={width * 0.05} y={width * 0.64} rotate={-6} depth={0.45}>
				<Photo source={PHOTO.checklist} size={width * 0.25} round={18} />
			</Float>
			<Float
				{...s}
				x={(width - card) / 2}
				y={width * 0.3}
				rotate={-2}
				depth={0.15}
			>
				<View>
					<TaskCard
						width={card}
						title={typed}
						taskKey="ZAD-12"
						labels={[FRONTEND, GROWTH]}
						subtasks={`${complete ? subtasks : 2}/5`}
						comments={6}
						done={done}
						caret={complete ? undefined : PLAYERS.olive.color}
					/>
					<Hand player={PLAYERS.blackie} cursor={blackie} />
				</View>
			</Float>
		</View>
	);
}

const NOTE =
	"Goal: ship the onboarding by Friday\nOwner: Molly · Design: Olive\nLaunch checklist is ready";

/** Slide 4: Olive writes the page as you watch, her caret and name moving with the words. */
function NotesArt({ index, progress, width, active }: ArtProps) {
	const s = { index, progress };
	const page = Math.min(width - 64, 320);
	const typed = useTyping(NOTE, active, { speed: 45, hold: 2600, start: 500 });
	const lines = typed.split("\n");
	return (
		<View className="flex-1">
			<Float {...s} x={(width - page) / 2} y={6} rotate={-2} depth={0.15}>
				<Card className="overflow-hidden" width={page}>
					<Image
						source={PHOTO.desk}
						style={{ width: page, height: page * 0.28 }}
						resizeMode="cover"
						accessibilityIgnoresInvertColors
					/>
					<View className="gap-2 p-4" style={{ minHeight: 150 }}>
						<Text className="font-semibold text-lg text-foreground">
							Q3 launch plan
						</Text>
						{lines.map((line, i) => (
							// oxlint-disable-next-line react/no-array-index-key -- lines only grow at the end
							<View key={i} className="flex-row items-center">
								<Text className="font-normal text-sm text-foreground">
									{line}
								</Text>
								{i === lines.length - 1 && (
									<View className="flex-row items-center">
										<Caret color={PLAYERS.olive.color} height={17} />
										<View
											className="ml-0.5 -translate-y-3 rounded-sm px-1"
											style={{ backgroundColor: PLAYERS.olive.color }}
										>
											<Text className="font-bold text-[9px] text-[#141612]">
												Olive
											</Text>
										</View>
									</View>
								)}
							</View>
						))}
					</View>
				</Card>
			</Float>
			<Float {...s} x={width * 0.08} y={page * 0.9} rotate={-7} depth={0.6}>
				<Photo source={PHOTO.board} size={width * 0.24} round={18} />
			</Float>
		</View>
	);
}

const CHAT = [
	{ face: 2, name: "Amina", text: "Shipped it 🎉" },
	{ face: 3, name: "Kofi", text: "The onboarding looks great" },
	{ face: 0, name: "Molly", text: "Release notes are up" },
	{ face: 1, name: "Brian", text: "Merging the docs now" },
];

/**
 * Slide 5: the launch photo, and the team's chat beside it: someone's typing, then their
 * message lands, one after another, round and round.
 */
function TeamArt({ index, progress, width, active }: ArtProps) {
	const s = { index, progress };
	const tile = Math.min(width * 0.38, 170);
	const beat = useBeat(active, 2400);
	// the last two messages, and the next one being typed
	const shown = [beat - 1, beat].filter((b) => b >= 0);
	const next = CHAT[(beat + 1) % CHAT.length];
	return (
		<View className="flex-1">
			<Float {...s} x={width * 0.06} y={10} rotate={-5} depth={0.4}>
				<Card className="gap-2 p-2 pb-3" width={tile}>
					<Image
						source={PHOTO.laugh}
						style={{ width: tile - 18, height: tile - 18, borderRadius: 10 }}
						accessibilityIgnoresInvertColors
					/>
					<View className="px-1">
						<Text className="font-semibold text-sm text-foreground">
							Launch day
						</Text>
						<Text className="font-normal text-xs text-muted">
							Shared 8 photos
						</Text>
					</View>
				</Card>
			</Float>
			<Float {...s} x={width * 0.58} y={tile * 0.4} rotate={6} depth={0.6}>
				<Photo source={PHOTO.office} size={tile * 0.62} round={18} />
			</Float>
			<View
				// pinned to the picture's bottom, so the chat always ends clear of the headline
				className="absolute right-6 bottom-4 left-6 gap-2"
			>
				{shown.map((b) => (
					<Message key={b} {...CHAT[b % CHAT.length]} />
				))}
				{active && <Typing key={beat} name={next.name} face={next.face} />}
			</View>
		</View>
	);
}

function Message({
	face,
	name,
	text,
}: {
	face: number;
	name: string;
	text: string;
}) {
	const enter = useSharedValue(0);
	useEffect(() => {
		enter.value = withTiming(1, { duration: 320 });
	}, [enter]);
	const style = useAnimatedStyle(() => ({
		opacity: enter.value,
		transform: [{ translateY: (1 - enter.value) * 10 }],
	}));
	return (
		<Animated.View className="flex-row items-center gap-2" style={style}>
			<Image
				source={PHOTO.faces[face]}
				style={{ width: 28, height: 28, borderRadius: 14 }}
			/>
			<View className="rounded-xl rounded-bl-sm border border-border bg-surface px-3 py-1.5">
				<Text className="font-semibold text-[11px] text-muted">{name}</Text>
				<Text className="font-normal text-[13px] text-foreground">{text}</Text>
			</View>
		</Animated.View>
	);
}

/** "Someone is typing": three dots taking turns. */
function Typing({ face, name }: { face: number; name: string }) {
	return (
		<View className="flex-row items-center gap-2 opacity-80">
			<Image
				source={PHOTO.faces[face]}
				style={{ width: 22, height: 22, borderRadius: 11 }}
			/>
			<View className="flex-row gap-1 rounded-full bg-surface-secondary px-3 py-2">
				{[0, 1, 2].map((i) => (
					<Dot key={i} delay={i * 160} />
				))}
			</View>
			<Text className="font-normal text-xs text-muted">{name} is typing</Text>
		</View>
	);
}

function Dot({ delay }: { delay: number }) {
	const lift = useSharedValue(0);
	useEffect(() => {
		lift.value = withDelay(
			delay,
			withRepeat(
				withSequence(
					withTiming(1, { duration: 300 }),
					withTiming(0, { duration: 300 }),
				),
				-1,
			),
		);
	}, [delay, lift]);
	const style = useAnimatedStyle(() => ({
		opacity: 0.35 + lift.value * 0.65,
		transform: [{ translateY: -lift.value * 2 }],
	}));
	return (
		<Animated.View className="size-1.5 rounded-full bg-muted" style={style} />
	);
}
