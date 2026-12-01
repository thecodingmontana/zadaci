import { router } from "expo-router";
import { Alert, useThemeColor } from "heroui-native";
import type { ReactNode } from "react";
import {
	Image,
	KeyboardAvoidingView,
	Pressable,
	ScrollView,
	Text,
	View,
} from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon } from "@/icons";

const FACES = [
	require("../assets/onboarding/face-1.jpg"),
	require("../assets/onboarding/face-2.jpg"),
	require("../assets/onboarding/face-3.jpg"),
];

const enter = (step: number) =>
	FadeInDown.delay(80 * step)
		.springify()
		.damping(18);

/**
 * The sign-in screens: back, a small label, the headline and lead, then the form. Each part
 * springs in after the one before; the form rises with the keyboard.
 */
export function AuthShell({
	eyebrow,
	title,
	lead,
	faces = false,
	children,
	footer,
}: {
	eyebrow: string;
	title: string;
	lead: ReactNode;
	/** the team's faces above the headline (the first screen) */
	faces?: boolean;
	children: ReactNode;
	footer?: ReactNode;
}) {
	const insets = useSafeAreaInsets();
	const foreground = useThemeColor("foreground");
	return (
		<KeyboardAvoidingView className="flex-1 bg-background" behavior="padding">
			<ScrollView
				contentContainerClassName="grow px-6"
				contentContainerStyle={{
					paddingTop: insets.top + 8,
					paddingBottom: insets.bottom + 24,
				}}
				keyboardShouldPersistTaps="handled"
			>
				<View className="h-12 justify-center">
					{router.canGoBack() && (
						<Pressable
							accessibilityRole="button"
							accessibilityLabel="Back"
							onPress={() => router.back()}
							className="size-11 items-center justify-center rounded-full bg-surface shadow-sm"
							style={{ elevation: 2 }}
						>
							<Icon name="chevronLeft" color={foreground} />
						</Pressable>
					)}
				</View>

				<View className="gap-3 pt-8 pb-8">
					{faces && (
						<Animated.View entering={enter(0)} className="mb-2 flex-row">
							{FACES.map((face, i) => (
								<Image
									key={face}
									source={face}
									className="border-[3px] border-background"
									style={{
										width: 44,
										height: 44,
										borderRadius: 22,
										marginLeft: i ? -12 : 0,
									}}
								/>
							))}
						</Animated.View>
					)}
					<Animated.Text
						entering={enter(1)}
						className="font-semibold text-xs uppercase tracking-[1.5px] text-accent"
					>
						{eyebrow}
					</Animated.Text>
					<Animated.Text
						entering={enter(2)}
						className="font-bold text-[34px] leading-[38px] text-foreground"
					>
						{title}
					</Animated.Text>
					<Animated.Text
						entering={enter(3)}
						className="font-normal text-base leading-6 text-muted"
					>
						{lead}
					</Animated.Text>
				</View>

				<Animated.View entering={enter(4)} className="gap-4">
					{children}
				</Animated.View>

				{footer && <View className="mt-auto pt-8">{footer}</View>}
			</ScrollView>
		</KeyboardAvoidingView>
	);
}

/** A refusal from the server, under the form. */
export function FormError({ message }: { message: string | null }) {
	if (!message) return null;
	return (
		<Alert status="danger" accessibilityLiveRegion="polite">
			<Alert.Indicator />
			<Alert.Content>
				<Alert.Description>{message}</Alert.Description>
			</Alert.Content>
		</Alert>
	);
}

/** Small print under a form. */
export function Fine({ children }: { children: ReactNode }) {
	return (
		<Text className="text-center font-normal text-xs leading-5 text-muted">
			{children}
		</Text>
	);
}
