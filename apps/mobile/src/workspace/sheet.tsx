import { router } from "expo-router";
import { useThemeColor } from "heroui-native";
import type { ReactNode } from "react";
import { KeyboardAvoidingView, Pressable, Text, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
	FadeIn,
	runOnJS,
	SlideInDown,
	useAnimatedStyle,
	useSharedValue,
	withSpring,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon } from "@/icons";

/**
 * A bottom sheet over the screen: a grab handle and the title (drag them down, tap outside or
 * the ✕ to close), the content, and the footer held at the bottom.
 */
export function Sheet({
	title,
	busy,
	onClose,
	footer,
	children,
}: {
	title: string;
	/** while saving, the sheet stays put */
	busy?: boolean;
	/** for a sheet that isn't its own screen; screens close by going back */
	onClose?: () => void;
	footer?: ReactNode;
	children: ReactNode;
}) {
	const insets = useSafeAreaInsets();
	const muted = useThemeColor("muted");
	const border = useThemeColor("border");
	const y = useSharedValue(0);
	const close = () => !busy && (onClose ? onClose() : router.back());
	const drag = Gesture.Pan()
		.onChange((e) => {
			y.value = Math.max(0, y.value + e.changeY);
		})
		.onEnd((e) => {
			if (y.value > 120 || e.velocityY > 900) runOnJS(close)();
			y.value = withSpring(0, { damping: 20, stiffness: 220 });
		});
	const moved = useAnimatedStyle(() => ({
		transform: [{ translateY: y.value }],
	}));
	return (
		<KeyboardAvoidingView className="flex-1" behavior="padding">
			<Animated.View
				entering={FadeIn.duration(200)}
				className="flex-1 bg-black/40"
			>
				<Pressable
					className="flex-1"
					accessibilityLabel="Close"
					onPress={close}
				/>
			</Animated.View>
			<Animated.View
				entering={SlideInDown.duration(280)}
				className="absolute inset-x-0 bottom-0 max-h-[94%] rounded-t-3xl bg-surface"
				style={[{ paddingBottom: insets.bottom }, moved]}
			>
				<GestureDetector gesture={drag}>
					<View>
						<View className="items-center pt-2.5">
							<View
								className="h-1 w-10 rounded-full"
								style={{ backgroundColor: border }}
							/>
						</View>
						<View className="flex-row items-center gap-3 px-4 pt-2.5 pb-3">
							<Text
								className="min-w-0 flex-1 font-semibold text-base text-foreground"
								numberOfLines={2}
							>
								{title}
							</Text>
							<Pressable
								accessibilityRole="button"
								accessibilityLabel="Close"
								onPress={close}
								hitSlop={10}
							>
								<Icon name="close" size={18} color={muted} />
							</Pressable>
						</View>
					</View>
				</GestureDetector>
				{children}
				<View className="gap-2.5 border-t border-border px-4 pt-3 pb-3">
					{footer}
				</View>
			</Animated.View>
		</KeyboardAvoidingView>
	);
}
