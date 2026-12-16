import * as Haptics from "expo-haptics";
import {
	getSnapshot,
	jitter,
	LOOK,
	PX_COLS,
	PX_ROWS,
	ramp,
	subscribe,
	type ToastData,
	toast,
} from "@zadaci/shared/lib/toast";
import {
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
	useSyncExternalStore,
} from "react";
import { Pressable, Text, View } from "react-native";
import Animated, {
	Easing,
	FadeOut,
	useAnimatedStyle,
	useReducedMotion,
	useSharedValue,
	withRepeat,
	withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useUniwind } from "uniwind";
import { Icon } from "@/icons";

// The website's toasts (apps/web/src/components/toast) drawn for the phone: the same store and
// API (toast.success(…), toast.promise(…) from @zadaci/shared), the same bezel, icons and pixel
// timer. A tap spreads the stack out (the website does it on hover) and pauses the timers.

const PALETTE = {
	light: {
		text: "#1b1b19",
		mute: "#73736d",
		faint: "#a6a6a0",
		panel: "#ffffff",
		bezel: "#f0f0ee",
		line: "rgba(27, 27, 25, 0.08)",
		pxOff: "rgba(27, 27, 25, 0.06)",
	},
	dark: {
		text: "#f3f3ef",
		mute: "#a2a29a",
		faint: "#6e6e67",
		panel: "#1e1e1b",
		bezel: "#161513",
		line: "rgba(255, 255, 255, 0.07)",
		pxOff: "rgba(245, 245, 245, 0.05)",
	},
};
type Palette = (typeof PALETTE)["light"];

const GAP = 12;
const PEEK = 15;
const FALLBACK_H = 78;
const EASE = Easing.bezier(0.23, 1, 0.32, 1);

/** Put once over the app (app/_layout.tsx): it shows the toasts at the top of the screen. */
export function Toaster({ max = 3 }: { max?: number }) {
	const list = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
	const toasts = list.slice(0, max);
	const insets = useSafeAreaInsets();
	const { theme } = useUniwind();
	const colors = PALETTE[theme === "dark" ? "dark" : "light"];
	const [expanded, setExpanded] = useState(false);
	const [heights, setHeights] = useState<Record<number, number>>({});
	// down to one toast: nothing left to spread out
	if (expanded && toasts.length <= 1) setExpanded(false);
	// a success or a failure is felt as well as seen
	const newest = list[0];
	useEffect(() => {
		if (newest?.type === "success")
			void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
		if (newest?.type === "error")
			void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
	}, [newest?.id, newest?.type]);

	if (!toasts.length) return null;
	const heightOf = (t: ToastData) => heights[t.id] ?? FALLBACK_H;
	// each toast's top when the stack is spread out
	const tops: number[] = [];
	let acc = 0;
	for (const t of toasts) {
		tops.push(acc);
		acc += heightOf(t) + GAP;
	}
	const wrapH = expanded
		? toasts.reduce((sum, t) => sum + heightOf(t) + GAP, -GAP)
		: heightOf(toasts[0]) + 2 * PEEK;
	return (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={
				expanded ? "Stack the notifications" : "Show every notification"
			}
			onPress={() => toasts.length > 1 && setExpanded(!expanded)}
			className="absolute right-3 left-3"
			style={{ top: insets.top + 8, height: wrapH, zIndex: 1000 }}
		>
			{toasts.map((t, i) => {
				const y = tops[i] ?? 0;
				const depth = Math.min(i, 2);
				return (
					<Card
						key={t.id}
						t={t}
						colors={colors}
						ty={expanded ? y : depth * PEEK}
						scale={expanded ? 1 : 1 - depth * 0.05}
						front={expanded || i === 0}
						z={100 - i}
						paused={expanded}
						onHeight={(h) =>
							setHeights((prev) =>
								prev[t.id] === h ? prev : { ...prev, [t.id]: h },
							)
						}
					/>
				);
			})}
		</Pressable>
	);
}

function Card({
	t,
	colors,
	ty,
	scale,
	front,
	z,
	paused,
	onHeight,
}: {
	t: ToastData;
	colors: Palette;
	ty: number;
	scale: number;
	front: boolean;
	z: number;
	paused: boolean;
	onHeight: (h: number) => void;
}) {
	const reduceMotion = useReducedMotion();
	// comes down from above, slightly small and see-through, as on the website
	const y = useSharedValue(reduceMotion ? ty : ty - 26);
	const s = useSharedValue(reduceMotion ? scale : 0.9);
	const o = useSharedValue(0);
	useEffect(() => {
		const timing = { duration: reduceMotion ? 0 : 340, easing: EASE };
		y.value = withTiming(ty, timing);
		s.value = withTiming(scale, timing);
		o.value = withTiming(1, timing);
	}, [ty, scale, y, s, o, reduceMotion]);
	const style = useAnimatedStyle(() => ({
		opacity: o.value,
		transform: [{ translateY: y.value }, { scale: s.value }],
	}));
	const look = LOOK[t.type];
	const timed = t.type !== "pending" && t.duration > 0;
	const close = () => toast.dismiss(t.id);
	return (
		<Animated.View
			exiting={FadeOut.duration(220)}
			className="absolute top-0 right-0 left-0"
			style={[{ zIndex: z, transformOrigin: "50% 0%" }, style]}
			onLayout={(e) => onHeight(e.nativeEvent.layout.height)}
		>
			<View
				className="rounded-[18px] p-[5px]"
				style={{
					backgroundColor: colors.bezel,
					shadowColor: "#000",
					shadowOpacity: 0.18,
					shadowRadius: 22,
					shadowOffset: { width: 0, height: 14 },
					elevation: 10,
				}}
			>
				<View
					className="overflow-hidden rounded-[14px]"
					style={{ backgroundColor: colors.panel, opacity: front ? 1 : 0.0001 }}
				>
					<View className="flex-row items-stretch">
						<View className="min-w-0 flex-1 flex-row items-center gap-3 p-3">
							<View className="size-[30px] items-center justify-center">
								<Spin on={t.type === "pending"}>
									<Icon name={t.type} size={19} color={look.accent} />
								</Spin>
							</View>
							<View className="min-w-0 flex-1">
								<Text
									numberOfLines={1}
									className="font-medium text-[12.5px]"
									style={{ color: colors.text }}
								>
									{t.title}
								</Text>
								{t.desc ? (
									<Text
										numberOfLines={1}
										className="mt-0.5 font-normal text-[11px]"
										style={{ color: colors.mute }}
									>
										{t.desc}
									</Text>
								) : null}
							</View>
							<Pressable
								accessibilityRole="button"
								accessibilityLabel="Dismiss"
								hitSlop={10}
								onPress={close}
								className="size-6 items-center justify-center rounded-[7px]"
							>
								<Text className="text-[12.5px]" style={{ color: colors.faint }}>
									✕
								</Text>
							</Pressable>
						</View>
						{t.action && (
							<Pressable
								accessibilityRole="button"
								onPress={() => {
									t.action?.onClick?.();
									close();
								}}
								className="justify-center px-4"
								style={{ borderLeftWidth: 1, borderLeftColor: colors.line }}
							>
								<Text
									className="font-medium text-[11.5px]"
									style={{ color: colors.text }}
								>
									{t.action.label}
								</Text>
							</Pressable>
						)}
					</View>
					{timed && (
						<PixelTimer
							key={`${t.type}-${t.duration}`}
							t={t}
							off={colors.pxOff}
							paused={paused}
							onDone={close}
						/>
					)}
				</View>
			</View>
		</Animated.View>
	);
}

/** The pending icon turns, as the website's .tst-spin. */
function Spin({ on, children }: { on: boolean; children: React.ReactNode }) {
	const turn = useSharedValue(0);
	useEffect(() => {
		turn.value = on
			? withRepeat(
					withTiming(360, { duration: 900, easing: Easing.linear }),
					-1,
				)
			: 0;
	}, [on, turn]);
	const style = useAnimatedStyle(() => ({
		transform: [{ rotate: `${turn.value}deg` }],
	}));
	return <Animated.View style={style}>{children}</Animated.View>;
}

const ROWS = Array.from({ length: PX_ROWS }, (_, r) => r);
const COLS = Array.from({ length: PX_COLS }, (_, c) => c);

/** The website's pixel timer: two rows of pixels going out left to right as the time runs. */
function PixelTimer({
	t,
	off,
	paused,
	onDone,
}: {
	t: ToastData;
	off: string;
	paused: boolean;
	onDone: () => void;
}) {
	const [spent, setSpent] = useState(0);
	const pausedRef = useRef(paused);
	const doneRef = useRef(onDone);
	useLayoutEffect(() => {
		pausedRef.current = paused;
		doneRef.current = onDone;
	});
	useEffect(() => {
		let elapsed = 0;
		let prev = Date.now();
		const id = setInterval(() => {
			const now = Date.now();
			if (!pausedRef.current) elapsed += now - prev;
			prev = now;
			const p = Math.min(1, elapsed / t.duration);
			setSpent(Math.floor(p * PX_COLS));
			if (p >= 1) {
				clearInterval(id);
				doneRef.current();
			}
		}, 60);
		return () => clearInterval(id);
	}, [t.duration]);
	const look = LOOK[t.type];
	return (
		<View className="gap-0.5 px-3 pt-0.5 pb-2.5">
			{ROWS.map((r) => (
				<View key={r} className="flex-row gap-0.5">
					{COLS.map((c) => {
						const j = jitter(r, c);
						return (
							<View
								key={c}
								className="h-[3.5px] flex-1 rounded-[1px]"
								style={
									c >= spent
										? {
												backgroundColor: ramp(
													look.deep,
													look.tint,
													c / (PX_COLS - 1),
													0.68 + 0.52 * j,
												),
												opacity: 0.6 + 0.4 * j,
											}
										: { backgroundColor: off, opacity: 0.5 + 0.5 * j }
								}
							/>
						);
					})}
				</View>
			))}
		</View>
	);
}
