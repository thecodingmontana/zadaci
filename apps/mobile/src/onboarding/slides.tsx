import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import Animated, {
	Easing,
	interpolate,
	interpolateColor,
	useAnimatedStyle,
	useReducedMotion,
	useSharedValue,
	withDelay,
	withTiming,
} from "react-native-reanimated";
import { Icon } from "@/icons";
import { ZadaciMark } from "@/logo";
import {
	type ArtProps,
	Bubble,
	Card,
	Cursor,
	Faces,
	Float,
	here,
	PHOTO,
	Photo,
	PhotoCard,
} from "./parts";

// The words are the website's own (apps/web/src/components/home), so the app and the site sell
// Zadaci the same way.
export const SLIDES = [
	{
		title: "Turning team productivity into a daily habit.",
		lead: "Projects, tasks, notes and chat in one calm workspace. Built for teams, and for the AI agents they work with.",
		Art: HeroArt,
	},
	{
		title: "Every project, in the view you pick.",
		lead: "Drag cards between status columns, edit fields right in the table, or read the work by weeks on a timeline.",
		Art: ViewsArt,
	},
	{
		title: "Work that keeps moving forward.",
		lead: "Break a task into subtasks, assign it, @mention someone. They hear about it, and done means done.",
		Art: MoveArt,
	},
	{
		title: "Docs live right next to the work.",
		lead: "Notion-style pages with headings, lists, tables, embeds and covers, linked to a project if you like.",
		Art: NotesArt,
	},
	{
		title: "Your team, always in the loop.",
		lead: "Channels, direct messages and threads, plus a chat for any project or task. No more asking where it was.",
		Art: TeamArt,
	},
	{
		title: "Zad does the busywork.",
		lead: "Ask what's due or blocked, or tell it to create, assign or move tasks. Claude, Cursor and Codex can work in Zadaci as you, too.",
		Art: ZadArt,
	},
];

/**
 * 0 → 1 over `duration` once the slide is in view (after `delay`), back to 0 when it leaves, so
 * the moment plays again each time you return. Instantly 1 for reduced motion.
 */
function useArrival(active: boolean, delay = 0, duration = 600) {
	const reduceMotion = useReducedMotion();
	const value = useSharedValue(0);
	useEffect(() => {
		value.value = !active
			? 0
			: reduceMotion
				? 1
				: withDelay(
						delay,
						withTiming(1, { duration, easing: Easing.out(Easing.cubic) }),
					);
	}, [active, delay, duration, value, reduceMotion]);
	return value;
}

/** Slide 1: the team's photos, with teammates' cursors moving over them live. */
function HeroArt({ index, progress, width, active }: ArtProps) {
	const tile = Math.min(width * 0.34, 140);
	const s = { index, progress };
	return (
		<View className="flex-1">
			<Float {...s} x={width * 0.07} y={18} rotate={-8} depth={0.5}>
				<Photo source={PHOTO.board} size={tile} />
			</Float>
			<Float {...s} x={width * 0.58} y={4} rotate={7} depth={0.25} delay={300}>
				<Photo source={PHOTO.desk} size={tile * 0.88} />
			</Float>
			<Float
				{...s}
				x={width * 0.05}
				y={tile + 64}
				rotate={6}
				depth={0.35}
				delay={600}
			>
				<Photo source={PHOTO.meeting} size={tile * 0.92} />
			</Float>
			<Float
				{...s}
				x={width * 0.55}
				y={tile + 44}
				rotate={-6}
				depth={0.6}
				delay={900}
			>
				<Photo source={PHOTO.whiteboard} size={tile} />
			</Float>
			<Float {...s} x={width * 0.23} y={tile + 6} depth={0.12} delay={150}>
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
			{active && (
				<>
					<Cursor
						name="Ebra"
						color="#eab308"
						x={width * 0.42}
						y={tile * 0.55}
						path={[18, 10]}
					/>
					<Cursor
						name="Olive"
						color="#22c55e"
						x={width * 0.66}
						y={tile * 1.75}
						path={[14, 16]}
						delay={500}
					/>
					<Cursor
						name="Amina"
						color="#ea5a32"
						x={width * 0.2}
						y={tile * 2.05}
						path={[20, 8]}
						delay={900}
					/>
				</>
			)}
		</View>
	);
}

const VIEWS = ["Board", "List", "Calendar", "Timeline"];

/** Slide 2: the views switching on their own, and a card crossing the board to Done. */
function ViewsArt({ index, progress, width, active }: ArtProps) {
	const s = { index, progress };
	const board = Math.min(width - 48, 340);
	const column = (board - 32) / 3;
	const [view, setView] = useState(0);
	useEffect(() => {
		if (!active) return setView(0);
		const timer = setInterval(
			() => setView((v) => (v + 1) % VIEWS.length),
			1400,
		);
		return () => clearInterval(timer);
	}, [active]);
	const move = useArrival(active, 500, 1400);
	const travel = useAnimatedStyle(() => ({
		transform: [
			{ translateX: interpolate(move.value, [0, 1], [0, (column + 8) * 2]) },
			{ translateY: interpolate(move.value, [0, 0.5, 1], [0, -14, 0]) },
			{ rotate: `${interpolate(move.value, [0, 0.5, 1], [0, -4, 0])}deg` },
		],
	}));
	const columns = [
		{ name: "To do", dot: "#9a968f", cards: 2 },
		{ name: "Doing", dot: "#eab308", cards: 1 },
		{ name: "Done", dot: "#22c55e", cards: 1 },
	];
	return (
		<View className="flex-1">
			<Float {...s} x={(width - board) / 2} y={8} depth={0.2}>
				<View
					className="flex-row rounded-[10px] border border-border bg-surface p-1"
					style={{ width: board }}
				>
					{VIEWS.map((name, i) => (
						<View
							key={name}
							className={`flex-1 items-center rounded-md py-1.5 ${i === view ? "bg-foreground" : ""}`}
						>
							<Text
								className={`font-medium text-xs ${i === view ? "text-background" : "text-muted"}`}
							>
								{name}
							</Text>
						</View>
					))}
				</View>
			</Float>
			<Float {...s} x={(width - board) / 2} y={60} depth={0.1} delay={200}>
				<View className="flex-row gap-2" style={{ width: board }}>
					{columns.map((col, c) => (
						<View
							key={col.name}
							className="gap-2 rounded-xl bg-surface-secondary p-2"
							style={{ width: column }}
						>
							<View className="flex-row items-center gap-1.5 px-1">
								<View
									className="size-2 rounded-full"
									style={{ backgroundColor: col.dot }}
								/>
								<Text className="font-semibold text-[11px] text-foreground">
									{col.name}
								</Text>
							</View>
							{Array.from({ length: col.cards }, (_, i) => (
								<View
									key={i}
									className="gap-1.5 rounded-lg border border-border bg-surface p-2"
									style={{ opacity: c === 0 && i === 0 ? 0 : 1 }}
								>
									<View className="h-1.5 w-4/5 rounded-full bg-surface-tertiary" />
									<View className="h-1.5 w-1/2 rounded-full bg-surface-tertiary" />
								</View>
							))}
						</View>
					))}
				</View>
			</Float>
			{/* the card that travels from To do to Done */}
			<Float
				{...s}
				x={(width - board) / 2 + 8}
				y={60 + 34}
				depth={0.1}
				delay={200}
			>
				<Animated.View
					className="gap-1.5 rounded-lg border border-accent bg-surface p-2 shadow-md"
					style={[{ width: column - 16, elevation: 6 }, travel]}
				>
					<Text className="font-mono text-[9px] text-muted">WEB-12</Text>
					<Text
						className="font-semibold text-[11px] text-foreground"
						numberOfLines={1}
					>
						Launch page
					</Text>
					<Faces count={2} size={16} />
				</Animated.View>
			</Float>
			<Float
				{...s}
				x={width * 0.62}
				y={width * 0.62}
				rotate={-7}
				depth={0.55}
				delay={700}
			>
				<Photo source={PHOTO.whiteboard} size={width * 0.26} round={18} />
			</Float>
			<Float
				{...s}
				x={width * 0.08}
				y={width * 0.66}
				rotate={6}
				depth={0.45}
				delay={400}
			>
				<Card className="flex-row items-center gap-2 px-3 py-2">
					<Text className="font-semibold text-xs text-foreground">
						Calendar · Timeline · Table
					</Text>
				</Card>
			</Float>
		</View>
	);
}

/** Slide 3: a task that goes to Done as its slide arrives, and its assignee hearing about it. */
function MoveArt({ index, progress, width, active }: ArtProps) {
	const s = { index, progress };
	const card = Math.min(width - 72, 320);
	const status = useAnimatedStyle(() => ({
		backgroundColor: interpolateColor(
			here(progress.value, index),
			[0.7, 1],
			["#eeede9", "#dcfce7"],
		),
	}));
	const review = useAnimatedStyle(() => ({
		opacity: interpolate(progress.value, [index - 0.3, index], [1, 0], "clamp"),
	}));
	const done = useAnimatedStyle(() => ({
		opacity: interpolate(progress.value, [index - 0.3, index], [0, 1], "clamp"),
	}));
	const bar = useAnimatedStyle(() => ({
		width: `${interpolate(progress.value, [index - 0.8, index], [20, 80], "clamp")}%`,
	}));
	// the notification drops in a moment after you arrive
	const ping = useArrival(active, 700, 500);
	const notice = useAnimatedStyle(() => ({
		opacity: ping.value,
		transform: [{ translateY: interpolate(ping.value, [0, 1], [-30, 0]) }],
	}));
	return (
		<View className="flex-1">
			<Float {...s} x={width * 0.56} y={34} rotate={8} depth={0.55} delay={400}>
				<Photo source={PHOTO.focus} size={width * 0.32} />
			</Float>
			<Float
				{...s}
				x={width * 0.04}
				y={width * 0.7}
				rotate={-6}
				depth={0.45}
				delay={800}
			>
				<Photo source={PHOTO.checklist} size={width * 0.24} round={18} />
			</Float>
			<Animated.View className="absolute right-5 left-5 top-0" style={notice}>
				<Card className="flex-row items-center gap-3 px-3 py-2.5">
					<ZadaciMark size={26} />
					<View className="flex-1">
						<Text className="font-semibold text-xs text-foreground">
							Amina assigned you WEB-12
						</Text>
						<Text className="font-normal text-[11px] text-muted">
							Ship the new onboarding · now
						</Text>
					</View>
				</Card>
			</Animated.View>
			<Float
				{...s}
				x={(width - card) / 2}
				y={width * 0.27}
				rotate={-2}
				depth={0.15}
			>
				<Card className="gap-3 p-4" width={card}>
					<View className="flex-row items-center justify-between">
						<Text className="font-mono text-xs text-muted">WEB-12</Text>
						<Animated.View className="rounded-md px-2.5 py-1" style={status}>
							<Animated.Text
								className="font-semibold text-xs text-[#57544e]"
								style={review}
							>
								In review
							</Animated.Text>
							<Animated.View
								className="absolute inset-0 flex-row items-center justify-center gap-1"
								style={done}
							>
								<Icon name="check" size={12} color="#15803d" />
								<Text className="font-semibold text-xs text-[#15803d]">
									Done
								</Text>
							</Animated.View>
						</Animated.View>
					</View>
					<Text className="font-semibold text-base text-foreground">
						Ship the new onboarding
					</Text>
					<View className="gap-1.5">
						<View className="flex-row justify-between">
							<Text className="font-normal text-xs text-muted">Subtasks</Text>
							<Text className="font-medium text-xs text-foreground">
								4 of 5
							</Text>
						</View>
						<View className="h-1.5 overflow-hidden rounded-full bg-surface-tertiary">
							<Animated.View
								className="h-full rounded-full bg-accent"
								style={bar}
							/>
						</View>
					</View>
					<View className="flex-row items-center justify-between">
						<Faces count={3} />
						<Text className="font-medium text-xs text-muted">Due Friday</Text>
					</View>
				</Card>
			</Float>
		</View>
	);
}

/** Slide 4: a page with a cover, its lines writing themselves, and a slash command. */
function NotesArt({ index, progress, width, active }: ArtProps) {
	const s = { index, progress };
	const page = Math.min(width - 64, 320);
	const lines = [0.92, 0.78, 0.86, 0.55];
	return (
		<View className="flex-1">
			<Float {...s} x={(width - page) / 2} y={6} rotate={-2} depth={0.15}>
				<Card className="overflow-hidden" width={page}>
					<Animated.Image
						source={PHOTO.desk}
						style={{ width: page, height: page * 0.3 }}
						resizeMode="cover"
						accessibilityIgnoresInvertColors
					/>
					<View className="gap-2.5 p-4">
						<Text className="font-semibold text-lg text-foreground">
							Q3 launch plan
						</Text>
						{lines.map((w, i) => (
							<Line key={w} width={w} active={active} delay={200 + i * 260} />
						))}
						<View className="mt-1 flex-row gap-2">
							{["Goals", "Timeline", "Owners"].map((tag) => (
								<View
									key={tag}
									className="rounded-md bg-surface-secondary px-2 py-1"
								>
									<Text className="font-medium text-[11px] text-muted">
										{tag}
									</Text>
								</View>
							))}
						</View>
					</View>
				</Card>
			</Float>
			<Float
				{...s}
				x={width * 0.5}
				y={page * 0.8}
				rotate={4}
				depth={0.5}
				delay={500}
			>
				<Card className="gap-1 p-1.5" width={150}>
					{[
						["/", "Table"],
						["/", "Checklist"],
						["/", "Embed"],
					].map(([slash, name], i) => (
						<View
							key={name}
							className={`flex-row items-center gap-2 rounded-md px-2 py-1.5 ${i === 0 ? "bg-surface-secondary" : ""}`}
						>
							<Text className="font-mono text-xs text-accent">{slash}</Text>
							<Text className="font-medium text-xs text-foreground">
								{name}
							</Text>
						</View>
					))}
				</Card>
			</Float>
			<Float
				{...s}
				x={width * 0.08}
				y={page * 0.86}
				rotate={-7}
				depth={0.6}
				delay={800}
			>
				<Photo source={PHOTO.board} size={width * 0.24} round={18} />
			</Float>
		</View>
	);
}

/** A line of text being written: it grows to its width once the slide is in view. */
function Line({
	width,
	active,
	delay,
}: {
	width: number;
	active: boolean;
	delay: number;
}) {
	const grow = useArrival(active, delay, 500);
	const style = useAnimatedStyle(() => ({
		width: `${grow.value * width * 100}%`,
	}));
	return (
		<View className="h-2 w-full">
			<Animated.View
				className="h-2 rounded-full bg-surface-tertiary"
				style={style}
			/>
		</View>
	);
}

/** Slide 5: the team's moments, with the conversation happening right next to them. */
function TeamArt({ index, progress, width }: ArtProps) {
	const s = { index, progress };
	const tile = Math.min(width * 0.4, 160);
	return (
		<View className="flex-1">
			<Float {...s} x={width * 0.07} y={16} rotate={-5} depth={0.4}>
				<PhotoCard
					source={PHOTO.laugh}
					size={tile}
					title="Launch day"
					detail="Shared 8 photos"
				/>
			</Float>
			<Float
				{...s}
				x={width * 0.5}
				y={tile * 0.55}
				rotate={5}
				depth={0.25}
				delay={500}
			>
				<PhotoCard
					source={PHOTO.call}
					size={tile}
					title="# weekly-sync"
					detail="4 people"
				/>
			</Float>
			<Float {...s} x={width * 0.5} y={8} depth={0.6} delay={250}>
				<Bubble face={PHOTO.faces[2]} text="Shipped it 🎉" />
			</Float>
			<Float
				{...s}
				x={width * 0.06}
				y={tile * 1.55 + 54}
				depth={0.5}
				delay={700}
			>
				<Bubble face={PHOTO.faces[3]} text="Looks great, merging now" />
			</Float>
			<Float
				{...s}
				x={width * 0.7}
				y={tile * 1.55 + 40}
				rotate={-8}
				depth={0.7}
				delay={1000}
			>
				<Photo source={PHOTO.office} size={tile * 0.55} round={16} />
			</Float>
		</View>
	);
}

const ZAD_TASKS = [
	"Fix the login redirect",
	"Write the release notes",
	"Review the pricing page",
];

/** Slide 6: you ask Zad, and the tasks appear one by one; agents work alongside. */
function ZadArt({ index, progress, width, active }: ArtProps) {
	const s = { index, progress };
	const card = Math.min(width - 56, 330);
	return (
		<View className="flex-1">
			<Float {...s} x={width - card / 1.1 - 24} y={6} depth={0.3}>
				<View
					className="rounded-xl rounded-br-sm bg-foreground px-3.5 py-2.5"
					style={{ maxWidth: card / 1.1 }}
				>
					<Text className="font-medium text-sm text-background">
						Plan next week from the open bugs and assign them
					</Text>
				</View>
			</Float>
			<Float {...s} x={(width - card) / 2} y={84} depth={0.12} delay={200}>
				<Card className="gap-2.5 p-4" width={card}>
					<View className="flex-row items-center gap-2">
						<View className="size-6 items-center justify-center rounded-md bg-accent">
							<Text className="font-bold text-xs text-white">Z</Text>
						</View>
						<Text className="font-semibold text-sm text-foreground">Zad</Text>
						<Text className="font-normal text-xs text-muted">
							created 3 tasks
						</Text>
					</View>
					{ZAD_TASKS.map((task, i) => (
						<ZadTask
							key={task}
							task={task}
							face={i}
							active={active}
							delay={500 + i * 450}
						/>
					))}
				</Card>
			</Float>
			<Float {...s} x={width * 0.08} y={width * 0.82} depth={0.5} delay={600}>
				<View className="flex-row gap-2">
					{["Claude", "Cursor", "Codex"].map((agent) => (
						<Card key={agent} className="px-3 py-1.5">
							<Text className="font-semibold text-xs text-foreground">
								{agent}
							</Text>
						</Card>
					))}
				</View>
			</Float>
		</View>
	);
}

function ZadTask({
	task,
	face,
	active,
	delay,
}: {
	task: string;
	face: number;
	active: boolean;
	delay: number;
}) {
	const shown = useArrival(active, delay, 450);
	const style = useAnimatedStyle(() => ({
		opacity: shown.value,
		transform: [{ translateY: interpolate(shown.value, [0, 1], [10, 0]) }],
	}));
	return (
		<Animated.View
			className="flex-row items-center gap-2.5 rounded-lg border border-border px-2.5 py-2"
			style={style}
		>
			<View className="size-4 items-center justify-center rounded-full border-2 border-accent" />
			<Text
				className="flex-1 font-medium text-xs text-foreground"
				numberOfLines={1}
			>
				{task}
			</Text>
			<Animated.Image
				source={PHOTO.faces[face]}
				style={{ width: 18, height: 18, borderRadius: 9 }}
			/>
		</Animated.View>
	);
}
