import { Text, View } from "react-native";
import Animated, { useAnimatedStyle } from "react-native-reanimated";
import { Card, Cursor, Faces, PHOTO, Photo, useLoop } from "@/onboarding/parts";

// The sign-in screen's picture: a peek at the workspace you're about to open.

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
