import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { Button, Spinner, useThemeColor } from "heroui-native";
import { type ReactNode, useEffect, useRef, useState } from "react";
import {
	Image,
	type ImageSourcePropType,
	Pressable,
	Text,
	useWindowDimensions,
	View,
} from "react-native";
import Animated, {
	Easing,
	FadeInDown,
	interpolate,
	interpolateColor,
	type SharedValue,
	useAnimatedReaction,
	useAnimatedScrollHandler,
	useAnimatedStyle,
	useReducedMotion,
	useSharedValue,
	withDelay,
	withRepeat,
	withSequence,
	withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";
import { GoogleLogo, Icon } from "@/icons";
import { refreshSession, signInWithGoogle } from "@/lib/auth";
import { markIntroSeen } from "@/lib/intro";

// Photos from Unsplash (downloaded through its API; photographers in assets/onboarding/credits.json).
const PHOTO = {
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

const SLIDES = [
	{
		title: "Every project,\nin one calm place.",
		lead: "Boards, lists, timelines and docs for your whole team, planned together instead of across ten tabs.",
		Art: PlanArt,
	},
	{
		title: "Work that keeps\nmoving forward.",
		lead: "Assign it, set a date, and the right person hears about it. Subtasks, reviews and done, all in one place.",
		Art: MoveArt,
	},
	{
		title: "Your team,\nalways in the loop.",
		lead: "Chat, comments and notes sit right next to the work, so nobody has to ask where it was.",
		Art: TeamArt,
	},
];

/** First launch: what Zadaci is, in three animated slides, then sign-in. */
export default function Welcome() {
	const { width, height } = useWindowDimensions();
	const insets = useSafeAreaInsets();
	const scroll = useRef<Animated.ScrollView>(null);
	const progress = useSharedValue(0);
	const [page, setPage] = useState(0);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const onAccent = useThemeColor("accent-foreground");
	const last = page === SLIDES.length - 1;
	const artHeight = Math.min(height * 0.44, 400);

	const onScroll = useAnimatedScrollHandler((e) => {
		progress.value = e.contentOffset.x / width;
	});

	// the slide in view, from the scroll itself: swipes and the Next button alike
	function arrive(next: number) {
		setPage(next);
		void Haptics.selectionAsync();
	}
	useAnimatedReaction(
		() => Math.round(progress.value),
		(next, before) => {
			if (before !== null && next !== before) scheduleOnRN(arrive, next);
		},
	);

	async function toSignIn(email: boolean) {
		await markIntroSeen();
		router.replace({
			pathname: "/sign-in",
			params: email ? { email: "1" } : {},
		});
	}

	async function google() {
		setBusy(true);
		setError(null);
		await markIntroSeen();
		const result = await signInWithGoogle().catch(
			(e: Error) => e.message || "Couldn't reach Google. Try again.",
		);
		setBusy(false);
		if (result === "signed-in") return refreshSession();
		if (result === "two-factor") return router.replace("/two-factor");
		if (result !== "cancelled") setError(result);
	}

	return (
		<View className="flex-1 bg-background" style={{ paddingTop: insets.top }}>
			<View className="h-12 flex-row items-center gap-1.5 px-6">
				{SLIDES.map((slide, i) => (
					<Segment key={slide.title} index={i} progress={progress} />
				))}
				<Pressable
					accessibilityRole="button"
					onPress={() => toSignIn(false)}
					hitSlop={12}
					disabled={last}
					className="ml-4"
					style={{ opacity: last ? 0 : 1 }}
				>
					<Text className="font-semibold text-sm text-muted">Skip</Text>
				</Pressable>
			</View>

			<Animated.ScrollView
				ref={scroll}
				horizontal
				pagingEnabled
				bounces={false}
				showsHorizontalScrollIndicator={false}
				onScroll={onScroll}
				scrollEventThrottle={16}
				className="flex-1"
			>
				{SLIDES.map(({ title, lead, Art }, i) => (
					<View key={title} style={{ width }}>
						<View style={{ height: artHeight }}>
							<Art index={i} progress={progress} width={width} />
						</View>
						<Words index={i} progress={progress} title={title} lead={lead} />
					</View>
				))}
			</Animated.ScrollView>

			<View
				className="gap-3 px-6"
				style={{ paddingBottom: insets.bottom + 16 }}
			>
				{error && (
					<Text className="text-center font-normal text-sm text-danger">
						{error}
					</Text>
				)}
				{last ? (
					<Animated.View
						entering={FadeInDown.springify().damping(16)}
						className="gap-3"
					>
						<Button
							variant="outline"
							size="lg"
							onPress={google}
							isDisabled={busy}
						>
							{busy ? <Spinner /> : <GoogleLogo />}
							<Button.Label>Continue with Google</Button.Label>
						</Button>
						<Button size="lg" onPress={() => toSignIn(true)} isDisabled={busy}>
							<Icon name="mail" size={18} color={onAccent} />
							<Button.Label>Continue with email</Button.Label>
						</Button>
					</Animated.View>
				) : (
					<Button
						size="lg"
						onPress={() => scroll.current?.scrollTo({ x: (page + 1) * width })}
					>
						<Button.Label>Next</Button.Label>
						<Icon name="arrowRight" size={18} color={onAccent} />
					</Button>
				)}
				<Pressable
					accessibilityRole="link"
					onPress={() => toSignIn(false)}
					hitSlop={8}
				>
					<Text className="text-center font-normal text-sm text-muted">
						Already have an account?{" "}
						<Text className="font-semibold text-foreground">Sign in</Text>
					</Text>
				</Pressable>
			</View>
		</View>
	);
}

type Slide = { index: number; progress: SharedValue<number> };

/** One part of the progress bar at the top, filling as you swipe. */
function Segment({ index, progress }: Slide) {
	const fill = useAnimatedStyle(() => ({
		width: `${interpolate(progress.value, [index - 1, index], [0, 100], "clamp")}%`,
	}));
	return (
		<View className="h-1 flex-1 overflow-hidden rounded-full bg-surface-tertiary">
			<Animated.View className="h-full rounded-full bg-accent" style={fill} />
		</View>
	);
}

/** The headline and lead: they fade and slide with the swipe. */
function Words({
	index,
	progress,
	title,
	lead,
}: Slide & { title: string; lead: string }) {
	const style = useAnimatedStyle(() => ({
		opacity: interpolate(
			progress.value,
			[index - 0.6, index, index + 0.6],
			[0, 1, 0],
			"clamp",
		),
		transform: [
			{
				translateX: interpolate(
					progress.value,
					[index - 1, index, index + 1],
					[60, 0, -60],
				),
			},
		],
	}));
	return (
		<Animated.View className="gap-3 px-6 pt-6" style={style}>
			<Text className="font-bold text-[34px] leading-[38px] text-foreground">
				{title}
			</Text>
			<Text className="font-normal text-base leading-6 text-muted">{lead}</Text>
		</Animated.View>
	);
}

/**
 * Something in a slide's picture: it springs in as its slide arrives (scale, tilt, fade), drifts
 * at its own depth as you swipe (parallax), and floats gently while it's on screen.
 */
function Float({
	index,
	progress,
	x,
	y,
	rotate = 0,
	depth = 0.3,
	delay = 0,
	children,
}: Slide & {
	x: number;
	y: number;
	rotate?: number;
	depth?: number;
	delay?: number;
	children: ReactNode;
}) {
	const { width } = useWindowDimensions();
	const reduceMotion = useReducedMotion();
	const drift = useSharedValue(0);
	useEffect(() => {
		if (reduceMotion) return;
		drift.value = withDelay(
			delay,
			withRepeat(
				withSequence(
					withTiming(-7, { duration: 1800, easing: Easing.inOut(Easing.sin) }),
					withTiming(7, { duration: 1800, easing: Easing.inOut(Easing.sin) }),
				),
				-1,
				true,
			),
		);
	}, [delay, drift, reduceMotion]);
	const style = useAnimatedStyle(() => {
		// 1 on its own slide, 0 a whole slide away either side
		const here = 1 - Math.min(Math.abs(progress.value - index), 1);
		return {
			opacity: interpolate(here, [0, 0.4, 1], [0, 0.6, 1]),
			transform: [
				{ translateX: (index - progress.value) * width * depth },
				{ translateY: drift.value + (1 - here) * 40 },
				{ rotate: `${rotate + (1 - here) * (rotate >= 0 ? 14 : -14)}deg` },
				{ scale: interpolate(here, [0, 1], [0.7, 1]) },
			],
		};
	});
	return (
		<Animated.View className="absolute" style={[{ left: x, top: y }, style]}>
			{children}
		</Animated.View>
	);
}

function Photo({
	source,
	size,
	round = 28,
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

function Faces({ count = 3, size = 26 }: { count?: number; size?: number }) {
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

type Art = Slide & { width: number };

/** Slide 1: the team's photos around the one thing they're planning. */
function PlanArt({ index, progress, width }: Art) {
	const tile = Math.min(width * 0.36, 150);
	const s = { index, progress };
	return (
		<View className="flex-1">
			<Float {...s} x={width * 0.08} y={20} rotate={-9} depth={0.5}>
				<Photo source={PHOTO.board} size={tile} />
			</Float>
			<Float {...s} x={width * 0.58} y={6} rotate={7} depth={0.25} delay={300}>
				<Photo source={PHOTO.desk} size={tile * 0.9} />
			</Float>
			<Float
				{...s}
				x={width * 0.06}
				y={tile + 70}
				rotate={6}
				depth={0.35}
				delay={600}
			>
				<Photo source={PHOTO.meeting} size={tile * 0.95} />
			</Float>
			<Float
				{...s}
				x={width * 0.56}
				y={tile + 50}
				rotate={-7}
				depth={0.6}
				delay={900}
			>
				<Photo source={PHOTO.whiteboard} size={tile} />
			</Float>
			<Float {...s} x={width * 0.18} y={tile + 18} depth={0.15} delay={150}>
				<View
					className="flex-row items-center gap-3 rounded-full bg-surface py-2 pr-2 pl-4 shadow-lg"
					style={{ elevation: 8 }}
				>
					<Text className="font-medium text-sm text-foreground">
						Plan the Q3 launch
					</Text>
					<View className="size-8 items-center justify-center rounded-full bg-accent">
						<Icon name="plus" size={16} color="#fff" />
					</View>
				</View>
			</Float>
		</View>
	);
}

/** Slide 2: a task that goes to Done as its slide arrives, and its subtasks filling up. */
function MoveArt({ index, progress, width }: Art) {
	const s = { index, progress };
	const card = Math.min(width - 72, 320);
	const status = useAnimatedStyle(() => {
		const here = 1 - Math.min(Math.abs(progress.value - index), 1);
		return {
			backgroundColor: interpolateColor(here, [0.7, 1], ["#eeede9", "#dcfce7"]),
		};
	});
	const review = useAnimatedStyle(() => ({
		opacity: interpolate(progress.value, [index - 0.3, index], [1, 0], "clamp"),
	}));
	const done = useAnimatedStyle(() => ({
		opacity: interpolate(progress.value, [index - 0.3, index], [0, 1], "clamp"),
	}));
	const bar = useAnimatedStyle(() => ({
		width: `${interpolate(progress.value, [index - 0.8, index], [20, 80], "clamp")}%`,
	}));
	return (
		<View className="flex-1">
			<Float {...s} x={width * 0.52} y={4} rotate={8} depth={0.55} delay={400}>
				<Photo source={PHOTO.focus} size={width * 0.36} />
			</Float>
			<Float
				{...s}
				x={width * 0.04}
				y={width * 0.62}
				rotate={-6}
				depth={0.45}
				delay={800}
			>
				<Photo source={PHOTO.checklist} size={width * 0.26} round={22} />
			</Float>
			<Float
				{...s}
				x={(width - card) / 2}
				y={width * 0.22}
				rotate={-2}
				depth={0.15}
			>
				<View
					className="gap-3 rounded-3xl bg-surface p-5 shadow-xl"
					style={{ width: card, elevation: 10 }}
				>
					<View className="flex-row items-center justify-between">
						<Text className="font-medium text-xs tracking-wider text-muted">
							WEB-12
						</Text>
						<Animated.View className="rounded-full px-3 py-1" style={status}>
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
					<Text className="font-bold text-lg text-foreground">
						Ship the new onboarding
					</Text>
					<View className="gap-1.5">
						<View className="flex-row justify-between">
							<Text className="font-normal text-xs text-muted">Subtasks</Text>
							<Text className="font-medium text-xs text-foreground">
								4 of 5
							</Text>
						</View>
						<View className="h-2 overflow-hidden rounded-full bg-surface-tertiary">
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
				</View>
			</Float>
		</View>
	);
}

/** Slide 3: the team's moments, with the conversation happening right next to them. */
function TeamArt({ index, progress, width }: Art) {
	const s = { index, progress };
	const tile = Math.min(width * 0.4, 168);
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
					title="Weekly sync"
					detail="4 people"
				/>
			</Float>
			<Float {...s} x={width * 0.5} y={8} depth={0.6} delay={250}>
				<Bubble face={PHOTO.faces[2]} text="Shipped it 🎉" />
			</Float>
			<Float
				{...s}
				x={width * 0.06}
				y={tile * 1.55 + 60}
				depth={0.5}
				delay={700}
			>
				<Bubble face={PHOTO.faces[3]} text="Looks great, merging now" />
			</Float>
			<Float
				{...s}
				x={width * 0.7}
				y={tile * 1.55 + 46}
				rotate={-8}
				depth={0.7}
				delay={1000}
			>
				<Photo source={PHOTO.office} size={tile * 0.55} round={20} />
			</Float>
		</View>
	);
}

function PhotoCard({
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
		<View
			className="gap-2 rounded-[28px] bg-surface p-2 pb-3 shadow-lg"
			style={{ width: size, elevation: 6 }}
		>
			<Image
				source={source}
				style={{ width: size - 16, height: size - 16, borderRadius: 22 }}
				accessibilityIgnoresInvertColors
			/>
			<View className="px-1.5">
				<Text className="font-semibold text-sm text-foreground">{title}</Text>
				<Text className="font-normal text-xs text-muted">{detail}</Text>
			</View>
		</View>
	);
}

function Bubble({ face, text }: { face: ImageSourcePropType; text: string }) {
	return (
		<View className="flex-row items-center gap-2">
			<Image
				source={face}
				className="border-2 border-surface"
				style={{ width: 34, height: 34, borderRadius: 17 }}
			/>
			<View
				className="rounded-2xl rounded-bl-sm bg-surface px-3 py-2 shadow-md"
				style={{ elevation: 4 }}
			>
				<Text className="font-medium text-xs text-foreground">{text}</Text>
			</View>
		</View>
	);
}
