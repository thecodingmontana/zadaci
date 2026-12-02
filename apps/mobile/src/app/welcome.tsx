import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { Button, Spinner, useThemeColor } from "heroui-native";
import { useRef, useState } from "react";
import { Pressable, Text, useWindowDimensions, View } from "react-native";
import Animated, {
	FadeIn,
	interpolate,
	type SharedValue,
	useAnimatedReaction,
	useAnimatedScrollHandler,
	useAnimatedStyle,
	useSharedValue,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";
import { GoogleLogo, Icon } from "@/icons";
import { refreshSession, signInWithGoogle } from "@/lib/auth";
import { markIntroSeen } from "@/lib/intro";
import { useTyping } from "@/onboarding/parts";
import { MultiplayerTitle, SLIDES } from "@/onboarding/slides";

/** First launch: what Zadaci does, in animated slides, then sign-in. */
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
	const artHeight = Math.min(height * 0.46, 400);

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
					<View key={lead} style={{ width }}>
						<View className="pt-5" style={{ height: artHeight }}>
							<Art
								index={i}
								progress={progress}
								width={width}
								active={page === i}
							/>
						</View>
						<Words
							index={i}
							progress={progress}
							title={title}
							lead={lead}
							active={page === i}
						/>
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
					<Animated.View entering={FadeIn.duration(250)} className="gap-3">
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
					<Text className="text-center font-normal text-[14.5px] text-muted">
						Already have an account?{" "}
						<Text className="font-semibold text-foreground">Sign in</Text>
					</Text>
				</Pressable>
			</View>
		</View>
	);
}

type Slide = { index: number; progress: SharedValue<number> };

/** The headline and lead, in the website's type: they fade and slide with the swipe. */
function Words({
	index,
	progress,
	title,
	lead,
	active,
}: Slide & { title?: string; lead: string; active: boolean }) {
	// typed in each time the slide arrives, and left there
	const typed = useTyping(title ?? "", active, {
		speed: 38,
		hold: 1e9,
		start: 250,
	});
	const typing = typed.length < (title ?? "").length;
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
		<Animated.View className="gap-3 px-6 pt-4" style={style}>
			{/* slide 1's headline is the website's multiplayer hero; the others type in */}
			{index === 0 && title ? (
				<MultiplayerTitle text={title} active={active} />
			) : (
				title && (
					<Text
						className="font-display text-[32px] leading-[36px] text-foreground"
						style={{ letterSpacing: -1.1 }}
					>
						{typed}
						{typing && <Text className="text-accent">|</Text>}
						{/* the rest, invisible, so the lead below doesn't jump as the words come */}
						<Text style={{ color: "transparent" }}>
							{title.slice(typed.length)}
						</Text>
					</Text>
				)
			)}
			<Text className="font-normal text-base leading-6 text-muted">{lead}</Text>
		</Animated.View>
	);
}
