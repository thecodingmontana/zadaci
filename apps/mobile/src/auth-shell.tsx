import { router } from "expo-router";
import { Alert, useThemeColor } from "heroui-native";
import type { ReactNode } from "react";
import {
	KeyboardAvoidingView,
	Pressable,
	ScrollView,
	Text,
	View,
} from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon } from "@/icons";
import { ZadaciLogo } from "@/logo";

// a short, calm fade, each part just after the one before
const enter = (step: number) => FadeIn.delay(60 * step).duration(320);

/**
 * The sign-in screens: back and the logo, the screen's own picture, a small label, the headline
 * and lead, then the form. Each part springs in after the one before; the form rises with the
 * keyboard.
 */
export function AuthShell({
	eyebrow,
	title,
	lead,
	art,
	children,
	footer,
}: {
	eyebrow: string;
	title: string;
	lead: ReactNode;
	/** the screen's own picture, above the headline (see auth-art.tsx) */
	art?: ReactNode;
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
				<View className="h-12 flex-row items-center justify-between">
					{router.canGoBack() ? (
						<Pressable
							accessibilityRole="button"
							accessibilityLabel="Back"
							onPress={() => router.back()}
							className="size-11 items-center justify-center rounded-full bg-surface shadow-sm"
							style={{ elevation: 2 }}
						>
							<Icon name="chevronLeft" color={foreground} />
						</Pressable>
					) : (
						<View />
					)}
					<ZadaciLogo size={24} />
				</View>

				<View className="gap-3 pt-6 pb-7">
					{art && (
						<Animated.View entering={enter(0)} className="mb-3">
							{art}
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
						className="font-display text-[32px] leading-[36px] text-foreground"
						style={{ letterSpacing: -1.1 }}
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
