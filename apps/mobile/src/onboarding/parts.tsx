import { type ReactNode, useEffect, useState } from "react";
import {
	Image,
	type ImageSourcePropType,
	Text,
	useWindowDimensions,
	View,
} from "react-native";
import Animated, {
	Easing,
	interpolate,
	type SharedValue,
	useAnimatedStyle,
	useReducedMotion,
	useSharedValue,
	withSequence,
	withTiming,
} from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";
import { Icon } from "@/icons";

// Photos from Unsplash (downloaded through its API; photographers in assets/onboarding/credits.json).
export const PHOTO = {
	board: require("../../assets/onboarding/plan-board.jpg"),
	desk: require("../../assets/onboarding/plan-desk.jpg"),
	meeting: require("../../assets/onboarding/plan-meeting.jpg"),
	whiteboard: require("../../assets/onboarding/plan-whiteboard.jpg"),
	focus: require("../../assets/onboarding/flow-focus.jpg"),
	checklist: require("../../assets/onboarding/flow-checklist.jpg"),
	call: require("../../assets/onboarding/team-call.jpg"),
	laugh: require("../../assets/onboarding/team-laugh.jpg"),
	office: require("../../assets/onboarding/team-highfive.jpg"),
	faces: [
		require("../../assets/onboarding/face-1.jpg"),
		require("../../assets/onboarding/face-2.jpg"),
		require("../../assets/onboarding/face-3.jpg"),
		require("../../assets/onboarding/face-4.jpg"),
	],
};

/** The teammates whose cursors move around, in the website's hero colours. */
export const PLAYERS = {
	olive: { name: "Olive", color: "#3ecf8e" },
	blackie: { name: "Blackie", color: "#f0883e" },
	molly: { name: "Molly", color: "#ffb703" },
};
export type Player = (typeof PLAYERS)[keyof typeof PLAYERS];

/** What every slide's picture gets: where the swipe is, and whether it's the slide in view. */
export type ArtProps = {
	index: number;
	progress: SharedValue<number>;
	width: number;
	active: boolean;
};

/** 1 on its own slide, 0 a whole slide away either side (a worklet). */
export function here(progress: number, index: number) {
	"worklet";
	return 1 - Math.min(Math.abs(progress - index), 1);
}

/**
 * Something in a slide's picture: it comes in as its slide arrives (scale, tilt, fade) and
 * drifts at its own depth as you swipe (parallax). Still otherwise: the life is in what's on it.
 */
export function Float({
	index,
	progress,
	x,
	y,
	rotate = 0,
	depth = 0.3,
	children,
}: Pick<ArtProps, "index" | "progress"> & {
	x: number;
	y: number;
	rotate?: number;
	depth?: number;
	children: ReactNode;
}) {
	const { width } = useWindowDimensions();
	const style = useAnimatedStyle(() => {
		const h = here(progress.value, index);
		return {
			opacity: interpolate(h, [0, 0.4, 1], [0, 0.6, 1]),
			transform: [
				{ translateX: (index - progress.value) * width * depth },
				{ translateY: (1 - h) * 40 },
				{ rotate: `${rotate + (1 - h) * (rotate >= 0 ? 14 : -14)}deg` },
				{ scale: interpolate(h, [0, 1], [0.8, 1]) },
			],
		};
	});
	return (
		<Animated.View className="absolute" style={[{ left: x, top: y }, style]}>
			{children}
		</Animated.View>
	);
}

/** A number that counts up every `ms` while `active` (0 when not): the beat loops run on. */
export function useBeat(active: boolean, ms: number) {
	// starts again from 0 each time it turns on
	const [beat, setBeat] = useState({ active, n: 0 });
	if (beat.active !== active) setBeat({ active, n: 0 });
	useEffect(() => {
		if (!active) return;
		const timer = setInterval(() => setBeat((b) => ({ ...b, n: b.n + 1 })), ms);
		return () => clearInterval(timer);
	}, [active, ms]);
	return active ? beat.n : 0;
}

/**
 * `text` typed out a character at a time while `active`, held, cleared, and typed again: the
 * whole of it at once for reduced motion.
 */
export function useTyping(
	text: string,
	active: boolean,
	{ speed = 55, hold = 2200, start = 300 } = {},
) {
	const reduceMotion = useReducedMotion();
	const [shown, setShown] = useState(0);
	// off, it starts typing from nothing next time
	if (!active && shown !== 0) setShown(0);
	useEffect(() => {
		if (!active || reduceMotion) return;
		let n = 0;
		let timer: ReturnType<typeof setTimeout>;
		const step = () => {
			if (n < text.length) {
				n += 1;
				setShown(n);
				timer = setTimeout(step, speed + Math.random() * speed * 0.6);
			} else {
				timer = setTimeout(() => {
					n = 0;
					setShown(0);
					timer = setTimeout(step, 600);
				}, hold);
			}
		};
		timer = setTimeout(step, start);
		return () => clearTimeout(timer);
	}, [text, active, speed, hold, start, reduceMotion]);
	return reduceMotion ? text : text.slice(0, shown);
}

/** A blinking text caret. */
export function Caret({
	color,
	height = 16,
}: {
	color: string;
	height?: number;
}) {
	const blink = useSharedValue(1);
	useEffect(() => {
		const id = setInterval(() => {
			blink.value = blink.value ? 0 : 1;
		}, 530);
		return () => clearInterval(id);
	}, [blink]);
	const style = useAnimatedStyle(() => ({ opacity: blink.value }));
	return (
		<Animated.View
			style={[
				{ width: 2, height, backgroundColor: color, marginLeft: 1 },
				style,
			]}
		/>
	);
}

const HAND_POINT =
	"M9 14 L9 4 A2.5 2.5 0 0 1 14 4 L14 12 L16 12 A6 6 0 0 1 22 18 L22 20 A7 7 0 0 1 15 27 L13 27 A8 8 0 0 1 5 19 L5 17.5 A4 4 0 0 1 9 14 Z";

/** Where a cursor is and how it's pressing; move it with moveCursor and tap it with pressCursor. */
export function useCursor(x = -60, y = -60) {
	return {
		x: useSharedValue(x),
		y: useSharedValue(y),
		rot: useSharedValue(0),
		press: useSharedValue(0),
	};
}
export type CursorState = ReturnType<typeof useCursor>;

// the website's cursor timing (multiplayer-text.tsx): 0.65s travel on an ease-in-out
export const TRAVEL = 650;
const EASE = Easing.bezier(0.77, 0, 0.175, 1);

export function moveCursor(
	c: CursorState,
	x: number,
	y: number,
	rot = 0,
	duration = TRAVEL,
) {
	c.x.value = withTiming(x, { duration, easing: EASE });
	c.y.value = withTiming(y, { duration, easing: EASE });
	c.rot.value = withTiming(rot, { duration });
}

export function pressCursor(c: CursorState) {
	c.press.value = withSequence(
		withTiming(1, { duration: 90 }),
		withTiming(0, { duration: 200 }),
	);
}

/** A teammate's live cursor, the website's hand with their name: travels, tilts and presses. */
export function Hand({
	player,
	cursor,
}: {
	player: Player;
	cursor: CursorState;
}) {
	const move = useAnimatedStyle(() => ({
		transform: [{ translateX: cursor.x.value }, { translateY: cursor.y.value }],
	}));
	const hand = useAnimatedStyle(() => ({
		transform: [
			{ rotate: `${cursor.rot.value}deg` },
			{ scale: 1 - cursor.press.value * 0.12 },
		],
	}));
	return (
		<Animated.View
			// wide enough for the name: Android wraps an absolute child to its parent's width
			className="absolute top-0 left-0 w-[140px]"
			style={move}
			pointerEvents="none"
		>
			<Animated.View style={hand}>
				<Svg width={22} height={25} viewBox="0 0 26 30" fill="none">
					<Path
						d={HAND_POINT}
						fill={player.color}
						stroke="#141612"
						strokeWidth={1.75}
						strokeLinejoin="round"
					/>
					<Path
						d="M12 17.5v4 M15 17.5v4 M18 17.5v4"
						stroke="#141612"
						strokeWidth={1.5}
						strokeLinecap="round"
					/>
				</Svg>
			</Animated.View>
			<View
				className="absolute top-[22px] left-[15px] rounded-full border-[1.5px] border-[#141612] px-2 py-0.5"
				style={{ backgroundColor: player.color }}
			>
				<Text
					numberOfLines={1}
					className="font-bold text-[11px] text-[#141612]"
				>
					{player.name}
				</Text>
			</View>
		</Animated.View>
	);
}

export function Photo({
	source,
	size,
	round = 24,
}: {
	source: ImageSourcePropType;
	size: number;
	round?: number;
}) {
	return (
		<View
			className="border-4 border-surface bg-surface shadow-lg"
			style={{ width: size, height: size, borderRadius: round, elevation: 6 }}
		>
			<Image
				source={source}
				style={{ width: "100%", height: "100%", borderRadius: round - 4 }}
				accessibilityIgnoresInvertColors
			/>
		</View>
	);
}

/** A white card, as the website's surfaces: rounded corners, a hairline and a soft shadow. */
export function Card({
	children,
	className = "",
	width,
}: {
	children: ReactNode;
	className?: string;
	width?: number;
}) {
	return (
		<View
			className={`rounded-[14px] border border-border bg-surface shadow-lg ${className}`}
			style={{ width, elevation: 8 }}
		>
			{children}
		</View>
	);
}

export type Label = { name: string; color: string };

/**
 * A task as the website's board draws it (ui.css .kcard): label tags with a coloured square,
 * the title, then the key in mono, priority bars, subtasks, comments and who it's assigned to.
 */
export function TaskCard({
	title,
	taskKey,
	labels = [],
	subtasks,
	comments,
	face = 0,
	width,
	done = false,
	caret,
}: {
	title: string;
	taskKey: string;
	labels?: Label[];
	subtasks?: string;
	comments?: number;
	face?: number;
	width?: number;
	done?: boolean;
	/** a caret's colour after the title, while it's being typed */
	caret?: string;
}) {
	return (
		<View
			className="gap-2 rounded-lg border border-border bg-surface px-3 py-2.5 shadow-sm"
			style={{ width, elevation: 2 }}
		>
			{labels.length > 0 && (
				<View className="flex-row flex-wrap gap-1">
					{labels.map((label) => (
						<View
							key={label.name}
							className="h-5 flex-row items-center gap-1.5 rounded-[5px] border border-border bg-surface pr-[7px] pl-1.5"
						>
							<View
								className="size-1.5 rounded-[2px]"
								style={{ backgroundColor: label.color }}
							/>
							<Text className="font-normal text-xs text-muted">
								{label.name}
							</Text>
						</View>
					))}
				</View>
			)}
			<View className="min-h-[19px] flex-row items-center">
				{done && (
					<View className="mr-1.5">
						<Icon name="checkCircle" size={15} color="#16a34a" />
					</View>
				)}
				<Text
					className={`shrink font-normal text-[13.5px] leading-[19px] ${done ? "text-muted line-through" : "text-foreground"}`}
				>
					{title}
				</Text>
				{caret && <Caret color={caret} />}
			</View>
			<View className="flex-row items-center gap-2.5">
				<Text className="font-mono text-[11px] text-muted">{taskKey}</Text>
				<PriorityBars />
				{subtasks && (
					<View className="flex-row items-center gap-[3px]">
						<Icon name="listChecks" size={12} color="#6b6760" />
						<Text className="font-normal text-xs text-muted">{subtasks}</Text>
					</View>
				)}
				{comments ? (
					<View className="flex-row items-center gap-[3px]">
						<Icon name="message" size={12} color="#6b6760" />
						<Text className="font-normal text-xs text-muted">{comments}</Text>
					</View>
				) : null}
				<Image
					source={PHOTO.faces[face]}
					className="ml-auto"
					style={{ width: 20, height: 20, borderRadius: 10 }}
				/>
			</View>
		</View>
	);
}

/** The website's priority icon: three bars, the first two filled (medium). */
function PriorityBars() {
	return (
		<View className="h-2.5 flex-row items-end gap-[1.5px]">
			{[4, 7, 10].map((h, i) => (
				<View
					key={h}
					className={`w-[3px] rounded-[1px] ${i < 2 ? "bg-foreground" : "bg-surface-tertiary"}`}
					style={{ height: h }}
				/>
			))}
		</View>
	);
}
