import * as Haptics from "expo-haptics";
import { useEffect, useState, useSyncExternalStore } from "react";
import {
	Platform,
	RefreshControl,
	type RefreshControlProps,
	Text,
	View,
} from "react-native";
import Animated, {
	FadeInUp,
	FadeOutUp,
	useAnimatedStyle,
	useSharedValue,
	withSpring,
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
 * the sync pill at the top of the screen shows the progress instead.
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

const COL = 14;
const GAP = 4;

/** A tiny board: a task card hops To do → In progress → Done, then ticks. */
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
	const [step, setStep] = useState(0);
	const x = useSharedValue(0);

	useEffect(() => {
		if (state !== "syncing") return;
		setStep(0);
		const id = setInterval(() => setStep((s) => (s + 1) % 3), 260);
		return () => clearInterval(id);
	}, [state]);
	const col = state === "done" ? 2 : step;
	useEffect(() => {
		x.value = withSpring(col * (COL + GAP), { damping: 14, stiffness: 220 });
	}, [col, x]);
	const card = useAnimatedStyle(() => ({
		transform: [{ translateX: x.value }],
	}));

	if (state === "idle") return null;
	const tones = [q.todo, q.progress, q.done];
	return (
		<Animated.View
			entering={FadeInUp.duration(180)}
			exiting={FadeOutUp.duration(220)}
			pointerEvents="none"
			style={{ top: insets.top + 60 }} // just under the top bar
			className="absolute self-center flex-row items-center gap-2.5 rounded-full border border-border bg-surface py-2 pr-3.5 pl-3"
			accessibilityLiveRegion="polite"
			accessibilityLabel={state === "done" ? "Up to date" : "Syncing"}
		>
			<View style={{ width: COL * 3 + GAP * 2, height: 14 }}>
				<View className="absolute inset-0 flex-row" style={{ gap: GAP }}>
					{tones.map((c) => (
						<View
							key={c}
							style={{
								width: COL,
								height: 14,
								borderRadius: 4,
								borderWidth: 1,
								borderColor: c,
								opacity: 0.55,
							}}
						/>
					))}
				</View>
				<Animated.View
					style={[
						{
							position: "absolute",
							top: 3,
							left: 2,
							width: COL - 4,
							height: 8,
							borderRadius: 2,
							backgroundColor: tones[col],
							alignItems: "center",
							justifyContent: "center",
						},
						card,
					]}
				>
					{state === "done" && (
						<Icon name="solar:check-linear" size={8} color="#fff" />
					)}
				</Animated.View>
			</View>
			<Text className="font-medium text-[13px] text-foreground">
				{state === "done" ? "Up to date" : "Syncing your work"}
			</Text>
		</Animated.View>
	);
}
