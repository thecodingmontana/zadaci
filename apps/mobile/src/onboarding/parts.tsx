import { type ReactNode, useEffect } from "react";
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
	withDelay,
	withRepeat,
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
 * Something in a slide's picture: it springs in as its slide arrives (scale, tilt, fade), drifts
 * at its own depth as you swipe (parallax), and floats gently while it's on screen.
 */
export function Float({
	index,
	progress,
	x,
	y,
	rotate = 0,
	depth = 0.3,
	delay = 0,
	children,
}: Pick<ArtProps, "index" | "progress"> & {
	x: number;
	y: number;
	rotate?: number;
	depth?: number;
	delay?: number;
	children: ReactNode;
}) {
	const { width } = useWindowDimensions();
	const drift = useLoop(delay, 7, 1800);
	const style = useAnimatedStyle(() => {
		const h = here(progress.value, index);
		return {
			opacity: interpolate(h, [0, 0.4, 1], [0, 0.6, 1]),
			transform: [
				{ translateX: (index - progress.value) * width * depth },
				{ translateY: drift.value + (1 - h) * 40 },
				{ rotate: `${rotate + (1 - h) * (rotate >= 0 ? 14 : -14)}deg` },
				{ scale: interpolate(h, [0, 1], [0.7, 1]) },
			],
		};
	});
	return (
		<Animated.View className="absolute" style={[{ left: x, top: y }, style]}>
			{children}
		</Animated.View>
	);
}

/** A value swinging between -size and size forever (still when the phone asks for less motion). */
export function useLoop(delay: number, size: number, duration: number) {
	const reduceMotion = useReducedMotion();
	const value = useSharedValue(0);
	useEffect(() => {
		if (reduceMotion) return;
		const ease = Easing.inOut(Easing.sin);
		value.value = withDelay(
			delay,
			withRepeat(
				withSequence(
					withTiming(-size, { duration, easing: ease }),
					withTiming(size, { duration, easing: ease }),
				),
				-1,
				true,
			),
		);
	}, [delay, size, duration, value, reduceMotion]);
	return value;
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

export function Faces({
	count = 3,
	size = 26,
}: {
	count?: number;
	size?: number;
}) {
	return (
		<View className="flex-row">
			{PHOTO.faces.slice(0, count).map((face, i) => (
				<Image
					key={face}
					source={face}
					className="border-2 border-surface"
					style={{
						width: size,
						height: size,
						borderRadius: size / 2,
						marginLeft: i ? -8 : 0,
					}}
				/>
			))}
		</View>
	);
}

/** A white card, as the website's surfaces: 10px corners, a hairline and a soft shadow. */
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

export function PhotoCard({
	source,
	size,
	title,
	detail,
}: {
	source: ImageSourcePropType;
	size: number;
	title: string;
	detail: string;
}) {
	return (
		<Card className="gap-2 p-2 pb-3" width={size}>
			<Image
				source={source}
				style={{ width: size - 18, height: size - 18, borderRadius: 10 }}
				accessibilityIgnoresInvertColors
			/>
			<View className="px-1">
				<Text className="font-semibold text-sm text-foreground">{title}</Text>
				<Text className="font-normal text-xs text-muted">{detail}</Text>
			</View>
		</Card>
	);
}

export function Bubble({
	face,
	text,
}: {
	face: ImageSourcePropType;
	text: string;
}) {
	return (
		<View className="flex-row items-center gap-2">
			<Image
				source={face}
				className="border-2 border-surface"
				style={{ width: 32, height: 32, borderRadius: 16 }}
			/>
			<View
				className="rounded-xl rounded-bl-sm border border-border bg-surface px-3 py-2 shadow-md"
				style={{ elevation: 4 }}
			>
				<Text className="font-medium text-xs text-foreground">{text}</Text>
			</View>
		</View>
	);
}

/**
 * A teammate's cursor with their name, wandering over the picture: the website's hero shows the
 * same live cursors.
 */
export function Cursor({
	name,
	color,
	x,
	y,
	path,
	delay = 0,
}: {
	name: string;
	color: string;
	x: number;
	y: number;
	/** how far it wanders, [dx, dy] */
	path: [number, number];
	delay?: number;
}) {
	const dx = useLoop(delay, path[0], 2400);
	const dy = useLoop(delay + 400, path[1], 2000);
	const style = useAnimatedStyle(() => ({
		transform: [{ translateX: dx.value }, { translateY: dy.value }],
	}));
	return (
		<Animated.View className="absolute" style={[{ left: x, top: y }, style]}>
			<Svg width={20} height={20} viewBox="0 0 24 24">
				<Path
					d="M4 2l15 8.5-6.6 1.7L9.5 19z"
					fill={color}
					stroke="#fff"
					strokeWidth={1.6}
					strokeLinejoin="round"
				/>
			</Svg>
			<View
				className="ml-3 rounded-md px-2 py-0.5"
				style={{ backgroundColor: color, marginTop: -2 }}
			>
				<Text className="font-semibold text-[11px] text-white">{name}</Text>
			</View>
		</Animated.View>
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
}: {
	title: string;
	taskKey: string;
	labels?: Label[];
	subtasks?: string;
	comments?: number;
	face?: number;
	width?: number;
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
							<Text className="font-normal text-xs text-[#57544e]">
								{label.name}
							</Text>
						</View>
					))}
				</View>
			)}
			<Text className="font-normal text-[13.5px] leading-[19px] text-foreground">
				{title}
			</Text>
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
