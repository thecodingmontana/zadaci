import * as Haptics from "expo-haptics";
import { useEffect, useSyncExternalStore } from "react";
import {
	Platform,
	RefreshControl,
	type RefreshControlProps,
	Text,
} from "react-native";
import { useThemeColor } from "heroui-native";
import Animated, {
	FadeIn,
	FadeOut,
	useAnimatedStyle,
	useSharedValue,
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
 * The app's pull-to-refresh: the native gesture, with the stock spinner hidden;
 * loading dots in the top bar show the progress instead.
 */
export function Refresh(props: RefreshControlProps) {
	useEffect(() => report(props.refreshing), [props.refreshing]);
	return (
		<RefreshControl
			{...props}
			tintColor="transparent"
			colors={["transparent"]}
			progressBackgroundColor="transparent"
			progressViewOffset={-200}
		/>
	);
}

/** One loading dot, rising in turn with the others. */
const STEP = 300; // each dot lights one step after the last
const CYCLE = STEP * 5; // a blank step, three dots, a beat with all three, then again

function Dot({ i, color }: { i: number; color: string }) {
	const o = useSharedValue(0.25);
	useEffect(() => {
		const on = (i + 1) * STEP;
		o.value = withRepeat(
			withSequence(
				withTiming(0.25, { duration: on }),
				withTiming(1, { duration: 120 }),
				withTiming(1, { duration: CYCLE - on - 240 }),
				withTiming(0.25, { duration: 120 }),
			),
			-1,
		);
	}, [i, o]);
	const style = useAnimatedStyle(() => ({ opacity: o.value }));
	return (
		<Animated.View
			style={[
				{ width: 6, height: 6, borderRadius: 3, backgroundColor: color },
				style,
			]}
		/>
	);
}

/** In the top bar while a page reloads: three dots, then "Up to date". */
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
			className="absolute self-center h-5 flex-row items-center gap-1.5"
			accessibilityLiveRegion="polite"
			accessibilityLabel={state === "done" ? "Up to date" : "Loading"}
		>
			{state === "done" ? (
				<Animated.View
					entering={FadeIn.duration(150)}
					className="flex-row items-center gap-1.5"
				>
					<Icon name="solar:check-circle-bold" size={14} color={q.done} />
					<Text className="font-medium text-[12px]" style={{ color: muted }}>
						Up to date
					</Text>
				</Animated.View>
			) : (
				[0, 1, 2].map((i) => <Dot key={i} i={i} color={muted} />)
			)}
		</Animated.View>
	);
}
