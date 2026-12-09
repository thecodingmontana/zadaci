import * as Haptics from "expo-haptics";
import { useEffect, useSyncExternalStore } from "react";
import {
	Platform,
	RefreshControl,
	type RefreshControlProps,
	View,
} from "react-native";
import { useThemeColor } from "heroui-native";
import Animated, {
	FadeIn,
	FadeOut,
	useAnimatedStyle,
	useSharedValue,
	withDelay,
	withRepeat,
	withSequence,
	withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon } from "@/icons";
import { useQ } from "@/workspace/task-bits";

type Sync = "idle" | "syncing" | "done";
let sync: Sync = "idle";
let startedAt = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();
const set = (next: Sync) => {
	sync = next;
	for (const l of listeners) l();
};

/** Keep the card moving long enough to read, then show "Up to date" for a moment. */
function report(refreshing: boolean) {
	clearTimeout(timer);
	if (refreshing) {
		startedAt = Date.now();
		return set("syncing");
	}
	if (sync !== "syncing") return;
	timer = setTimeout(
		() => {
			set("done");
			if (Platform.OS !== "web")
				Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
			timer = setTimeout(() => set("idle"), 1100);
		},
		Math.max(0, 750 - (Date.now() - startedAt)),
	);
}

/**
 * The app's pull-to-refresh: the native ring, which fills as you pull and refreshes once full,
 * in the accent colour; the top bar shows three pulsing dots, then a tick.
 */
export function Refresh(props: RefreshControlProps) {
	const accent = useThemeColor("accent");
	const surface = useThemeColor("surface");
	useEffect(() => report(props.refreshing), [props.refreshing]);
	return (
		<RefreshControl
			{...props}
			tintColor={accent}
			colors={[accent]}
			progressBackgroundColor={surface}
		/>
	);
}

/** In the top bar while a page reloads: three pulsing dots, then a tick (no words over the title). */
export function SyncPill() {
	const state = useSyncExternalStore(
		(l) => {
			listeners.add(l);
			return () => listeners.delete(l);
		},
		() => sync,
	);
	const insets = useSafeAreaInsets();
	const q = useQ();
	const muted = useThemeColor("muted");
	if (state === "idle") return null;
	return (
		<Animated.View
			entering={FadeIn.duration(150)}
			exiting={FadeOut.duration(200)}
			pointerEvents="none"
			style={{ top: insets.top + 17 }} // the top bar's empty middle, level with its icons
			className="absolute self-center h-5 flex-row items-center gap-1"
			accessibilityLiveRegion="polite"
			accessibilityLabel={state === "done" ? "Up to date" : "Refreshing"}
		>
			{state === "done" ? (
				<Animated.View entering={FadeIn.duration(150)}>
					<Icon name="solar:check-circle-bold" size={14} color={q.done} />
				</Animated.View>
			) : (
				[0, 1, 2].map((i) => <Dot key={i} delay={i * 160} color={muted} />)
			)}
		</Animated.View>
	);
}

/** One of the three dots: fades and lifts in turn with the others. */
function Dot({ delay, color }: { delay: number; color: string }) {
	const on = useSharedValue(0);
	useEffect(() => {
		on.value = withDelay(
			delay,
			withRepeat(
				withSequence(
					withTiming(1, { duration: 320 }),
					withTiming(0, { duration: 320 }),
				),
				-1,
			),
		);
	}, [on, delay]);
	const style = useAnimatedStyle(() => ({
		opacity: 0.35 + on.value * 0.65,
		transform: [{ translateY: -2 * on.value }],
	}));
	return (
		<Animated.View style={style}>
			<View
				className="size-1.5 rounded-full"
				style={{ backgroundColor: color }}
			/>
		</Animated.View>
	);
}
