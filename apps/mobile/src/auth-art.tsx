import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import Animated, {
	Easing,
	useAnimatedProps,
	useAnimatedStyle,
	useReducedMotion,
	useSharedValue,
	withDelay,
	withRepeat,
	withSequence,
	withSpring,
	withTiming,
} from "react-native-reanimated";
import Svg, { Circle } from "react-native-svg";
import { Icon } from "@/icons";
import { ZadaciMark } from "@/logo";
import { Card, Cursor, Faces, PHOTO, Photo, useLoop } from "@/onboarding/parts";

// Each sign-in screen's own picture: the workspace you're about to open, the email on its way,
// the authenticator's code.

/** A thing that bobs gently in place. */
function Bob({
	children,
	delay = 0,
	size = 5,
	style,
}: {
	children: React.ReactNode;
	delay?: number;
	size?: number;
	style?: object;
}) {
	const y = useLoop(delay, size, 2000);
	const animated = useAnimatedStyle(() => ({
		transform: [{ translateY: y.value }],
	}));
	return <Animated.View style={[style, animated]}>{children}</Animated.View>;
}

/** Sign in: a peek at the workspace, photos and a task with a teammate's cursor on it. */
export function SignInArt() {
	return (
		<View className="h-48 overflow-hidden rounded-2xl bg-accent/10">
			<Bob
				style={{
					position: "absolute",
					left: 18,
					top: 22,
					transform: [{ rotate: "-8deg" }],
				}}
			>
				<Photo source={PHOTO.board} size={96} round={18} />
			</Bob>
			<Bob delay={500} style={{ position: "absolute", right: 16, top: 14 }}>
				<Photo source={PHOTO.whiteboard} size={86} round={18} />
			</Bob>
			<Bob
				delay={900}
				size={4}
				style={{ position: "absolute", left: 70, right: 54, bottom: 18 }}
			>
				<Card className="gap-2 p-3">
					<View className="flex-row items-center justify-between">
						<Text className="font-mono text-[10px] text-muted">WEB-12</Text>
						<View className="rounded-md bg-[#dcfce7] px-2 py-0.5">
							<Text className="font-semibold text-[10px] text-[#15803d]">
								Done
							</Text>
						</View>
					</View>
					<Text className="font-semibold text-sm text-foreground">
						Ship the new onboarding
					</Text>
					<Faces count={3} size={20} />
				</Card>
			</Bob>
			<Cursor name="Olive" color="#22c55e" x={236} y={150} path={[14, 6]} />
		</View>
	);
}

/** The email code: an envelope, and the code rising out of it. */
export function MailArt() {
	const reduceMotion = useReducedMotion();
	const rise = useSharedValue(reduceMotion ? 1 : 0);
	useEffect(() => {
		if (!reduceMotion)
			rise.value = withDelay(300, withSpring(1, { damping: 12 }));
	}, [rise, reduceMotion]);
	const code = useAnimatedStyle(() => ({
		opacity: rise.value,
		transform: [
			{ translateY: (1 - rise.value) * 46 },
			{ rotate: `${(1 - rise.value) * -6}deg` },
		],
	}));
	return (
		<View className="h-48 items-center justify-end overflow-hidden rounded-2xl bg-accent/10 pb-5">
			<Animated.View className="absolute top-6" style={code}>
				<Card className="items-center gap-1 px-5 py-3">
					<Text className="font-medium text-[11px] text-muted">
						Your sign-in code
					</Text>
					<Text className="font-mono text-2xl tracking-[6px] text-foreground">
						••••••
					</Text>
				</Card>
			</Animated.View>
			<Bob size={3}>
				<View
					className="h-20 w-36 items-center justify-center rounded-xl bg-accent shadow-lg"
					style={{ elevation: 8 }}
				>
					<Icon name="mail" size={34} color="#fff" />
				</View>
			</Bob>
		</View>
	);
}

const RING = 2 * Math.PI * 18;
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/** Two-step: an authenticator app's entry, its code counting down on a ring. */
export function AuthenticatorArt() {
	const reduceMotion = useReducedMotion();
	const left = useSharedValue(1);
	const [code, setCode] = useState("381 204");
	useEffect(() => {
		if (reduceMotion) return;
		left.value = withRepeat(
			withSequence(
				withTiming(0, { duration: 6000, easing: Easing.linear }),
				withTiming(1, { duration: 0 }),
			),
			-1,
		);
		// a fresh made-up code each turn, as an authenticator shows
		const timer = setInterval(() => {
			const n = Math.floor(Math.random() * 1e6)
				.toString()
				.padStart(6, "0");
			setCode(`${n.slice(0, 3)} ${n.slice(3)}`);
		}, 6000);
		return () => clearInterval(timer);
	}, [left, reduceMotion]);
	const ring = useAnimatedProps(() => ({
		strokeDashoffset: RING * (1 - left.value),
	}));
	return (
		<View className="h-48 items-center justify-center overflow-hidden rounded-2xl bg-accent/10 px-6">
			<Bob size={4} style={{ alignSelf: "stretch" }}>
				<Card className="flex-row items-center gap-3 p-4">
					<ZadaciMark size={36} />
					<View className="flex-1 gap-0.5">
						<Text className="font-medium text-xs text-muted">Zadaci</Text>
						<Text className="font-mono text-[26px] text-accent">{code}</Text>
					</View>
					<Svg width={44} height={44} viewBox="0 0 44 44">
						<Circle
							cx={22}
							cy={22}
							r={18}
							stroke="#eeede9"
							strokeWidth={4}
							fill="none"
						/>
						<AnimatedCircle
							cx={22}
							cy={22}
							r={18}
							stroke="#ea5a32"
							strokeWidth={4}
							fill="none"
							strokeLinecap="round"
							strokeDasharray={RING}
							animatedProps={ring}
							transform="rotate(-90 22 22)"
						/>
					</Svg>
				</Card>
			</Bob>
			<View className="mt-3 flex-row items-center gap-1.5">
				<Icon name="key" size={14} color="#6b6760" />
				<Text className="font-medium text-xs text-muted">
					From your authenticator app
				</Text>
			</View>
		</View>
	);
}
