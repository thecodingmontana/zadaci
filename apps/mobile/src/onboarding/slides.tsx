import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import Animated, {
	Easing,
	interpolate,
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
	Float,
	PHOTO,
	Photo,
	PhotoCard,
	TaskCard,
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
		title: "Move work across the board.",
		lead: "Every project opens in the view you pick: drag cards between status columns, or edit fields right in the table.",
		Art: BoardArt,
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

const FRONTEND = { name: "Frontend", color: "#3b82f6" };
const CONTENT = { name: "Content", color: "#db2777" };
const GROWTH = { name: "Growth", color: "#ea580c" };

/** Slide 2: the board as the website draws it, and a card crossing from To do to Done. */
function BoardArt({ index, progress, width, active }: ArtProps) {
	const s = { index, progress };
	const board = Math.min(width - 40, 360);
	const column = (board - 8) / 2;
	const card = column - 16;
	// where the moving card lands: under Done's card, once its height is known
	const [landY, setLandY] = useState(120);
	const move = useArrival(active, 600, 1300);
	const travel = useAnimatedStyle(() => ({
		transform: [
			{ translateX: interpolate(move.value, [0, 1], [0, column + 8]) },
			{ translateY: interpolate(move.value, [0, 0.5, 1], [0, -18, landY]) },
			{ rotate: `${interpolate(move.value, [0, 0.5, 1], [0, -3, 0])}deg` },
		],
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
									{/* the moving card's place; it travels on top */}
									<View style={{ height: 118 }} />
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
			<Float {...s} x={(width - board) / 2 + 8} y={6 + 38} depth={0.12}>
				<Animated.View style={[{ width: card }, travel]}>
					<TaskCard
						title="Public changelog page"
						taskKey="ZAD-27"
						labels={[FRONTEND, CONTENT]}
						comments={1}
					/>
				</Animated.View>
			</Float>
		</View>
	);
}

/** Slide 3: a task with its subtasks and people, between the photos of the work. */
function MoveArt({ index, progress, width }: ArtProps) {
	const s = { index, progress };
	const card = Math.min(width - 80, 300);
	return (
		<View className="flex-1">
			<Float {...s} x={width * 0.56} y={10} rotate={8} depth={0.55} delay={400}>
				<Photo source={PHOTO.focus} size={width * 0.34} />
			</Float>
			<Float
				{...s}
				x={width * 0.05}
				y={width * 0.62}
				rotate={-6}
				depth={0.45}
				delay={800}
			>
				<Photo source={PHOTO.checklist} size={width * 0.26} round={18} />
			</Float>
			<Float
				{...s}
				x={(width - card) / 2}
				y={width * 0.3}
				rotate={-2}
				depth={0.15}
			>
				<TaskCard
					width={card}
					title="Ship the new onboarding"
					taskKey="ZAD-12"
					labels={[FRONTEND, GROWTH]}
					subtasks="4/5"
					comments={6}
				/>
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
					</View>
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

/** Slide 5: the team's moments, and the word that it shipped. */
function TeamArt({ index, progress, width }: ArtProps) {
	const s = { index, progress };
	const tile = Math.min(width * 0.5, 200);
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
			<Float {...s} x={width * 0.5} y={8} depth={0.6} delay={250}>
				<Bubble face={PHOTO.faces[2]} text="Shipped it 🎉" />
			</Float>
			<Float
				{...s}
				x={width * 0.56}
				y={tile * 0.62}
				rotate={-6}
				depth={0.7}
				delay={600}
			>
				<Photo source={PHOTO.office} size={tile * 0.72} round={18} />
			</Float>
		</View>
	);
}
