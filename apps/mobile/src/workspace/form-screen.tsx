import { router } from "expo-router";
import { Button, Spinner, useThemeColor } from "heroui-native";
import type { ReactNode } from "react";
import {
	KeyboardAvoidingView,
	Pressable,
	ScrollView,
	Text,
	View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon } from "@/icons";

/** A create form: close and title on top, the fields, and the action held above the keyboard. */
export function FormScreen({
	title,
	action,
	busy,
	disabled,
	onSubmit,
	children,
}: {
	title: string;
	action: string;
	busy: boolean;
	disabled: boolean;
	onSubmit: () => void;
	children: ReactNode;
}) {
	const insets = useSafeAreaInsets();
	const foreground = useThemeColor("foreground");
	const onAccent = useThemeColor("accent-foreground");
	return (
		<KeyboardAvoidingView className="flex-1 bg-background" behavior="padding">
			<View
				className="flex-row items-center gap-2 border-b border-border px-3 pb-2"
				style={{ paddingTop: insets.top + 8 }}
			>
				<Pressable
					accessibilityRole="button"
					accessibilityLabel="Close"
					onPress={() => router.back()}
					className="size-10 items-center justify-center"
				>
					<Icon name="chevronLeft" color={foreground} />
				</Pressable>
				<Text className="font-semibold text-lg text-foreground">{title}</Text>
			</View>
			<ScrollView
				contentContainerClassName="gap-5 p-5"
				keyboardShouldPersistTaps="handled"
			>
				{children}
			</ScrollView>
			<View
				className="border-t border-border px-5 pt-3"
				style={{ paddingBottom: insets.bottom + 12 }}
			>
				<Button size="lg" onPress={onSubmit} isDisabled={disabled || busy}>
					{busy ? (
						<Spinner color={onAccent} />
					) : (
						<Button.Label>{action}</Button.Label>
					)}
				</Button>
			</View>
		</KeyboardAvoidingView>
	);
}
