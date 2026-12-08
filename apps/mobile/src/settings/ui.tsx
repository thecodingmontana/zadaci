import { router } from "expo-router";
import { Switch, useThemeColor } from "heroui-native";
import type { ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon } from "@/icons";
import { useCollapsingTitle } from "@/workspace/shell";
import { PickPill, useQ } from "@/workspace/task-bits";
import { Refresh } from "@/workspace/refresh";

// The website's settings pieces (components/settings/ui.tsx), for a phone: a section's page, its
// heading, blocks with a title, and rows of a setting with its control under it.

/** A settings page: back, then the section scrolling under it. */
export function SettingsPage({
	title,
	children,
	refreshing = false,
	onRefresh,
}: {
	/** the section's name, shown beside back once its heading has scrolled away */
	title?: string;
	children: ReactNode;
	/** pull to refresh, where the page shows what's on the server */
	refreshing?: boolean;
	onRefresh?: () => void;
}) {
	const insets = useSafeAreaInsets();
	const foreground = useThemeColor("foreground");
	const accent = useThemeColor("accent");
	const border = useThemeColor("border");
	const head = useCollapsingTitle();
	return (
		<View className="flex-1 bg-background">
			<View
				className="flex-row items-center gap-1 px-3"
				style={{ paddingTop: insets.top + 6 }}
			>
				<Pressable
					accessibilityRole="button"
					accessibilityLabel="Back"
					onPress={() => router.back()}
					className="size-10 items-center justify-center"
				>
					<Icon name="chevronLeft" color={foreground} />
				</Pressable>
				{title && (
					<Animated.Text
						numberOfLines={1}
						accessibilityElementsHidden
						importantForAccessibility="no-hide-descendants"
						className="min-w-0 flex-1 font-semibold text-base text-foreground"
						style={head.title}
					>
						{title}
					</Animated.Text>
				)}
				<Animated.View
					pointerEvents="none"
					className="absolute inset-x-0 bottom-0 h-px"
					style={[{ backgroundColor: border }, head.line]}
				/>
			</View>
			<Animated.ScrollView
				onScroll={head.onScroll}
				scrollEventThrottle={16}
				contentContainerClassName="px-4 pt-2"
				contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}
				keyboardShouldPersistTaps="handled"
				refreshControl={
					onRefresh && (
						<Refresh
							refreshing={refreshing}
							onRefresh={onRefresh}
							tintColor={accent}
							colors={[accent]}
						/>
					)
				}
			>
				{children}
			</Animated.ScrollView>
		</View>
	);
}

/** The section's name and what it's for. */
export function SettingsHeader({
	title,
	lead,
}: {
	title: string;
	lead?: string;
}) {
	const q = useQ();
	return (
		<View className="mb-5 gap-1">
			<Text
				className="font-semibold text-[20px] text-foreground"
				style={{ letterSpacing: -0.3 }}
			>
				{title}
			</Text>
			{lead && (
				<Text
					className="font-normal text-[14px] leading-5"
					style={{ color: q.text2 }}
				>
					{lead}
				</Text>
			)}
		</View>
	);
}

/** A titled group of settings, with a line under its title (red for the danger zone). */
export function SBlock({
	title,
	danger,
	children,
}: {
	title?: string;
	danger?: boolean;
	children: ReactNode;
}) {
	const q = useQ();
	return (
		<View className="mb-6">
			{title && (
				<Text
					className="border-b border-border pb-3 font-semibold text-[14px] text-foreground"
					style={danger ? { color: q.red } : undefined}
				>
					{title}
				</Text>
			)}
			{children}
		</View>
	);
}

/** One setting: its name, a line about it, and the control under them. */
export function SRow({
	t,
	d,
	children,
}: {
	t: string;
	d?: ReactNode;
	children?: ReactNode;
}) {
	const q = useQ();
	return (
		<View className="gap-3 border-b border-border py-4">
			<View className="gap-1">
				<Text className="font-medium text-[14px] text-foreground">{t}</Text>
				{d && (
					<Text
						className="font-normal text-sm leading-5"
						style={{ color: q.text2 }}
					>
						{d}
					</Text>
				)}
			</View>
			{children}
		</View>
	);
}

/** A setting that's on or off: its name and line on the left, the switch on the right. */
export function SToggle({
	t,
	d,
	value,
	onChange,
	disabled,
}: {
	t: string;
	d?: ReactNode;
	value: boolean;
	onChange: (value: boolean) => void;
	disabled?: boolean;
}) {
	const q = useQ();
	return (
		<View className="flex-row items-center gap-4 border-b border-border py-4">
			<View className="min-w-0 flex-1 gap-1">
				<Text className="font-medium text-[14px] text-foreground">{t}</Text>
				{d && (
					<Text
						className="font-normal text-sm leading-5"
						style={{ color: q.text2 }}
					>
						{d}
					</Text>
				)}
			</View>
			<Switch
				accessibilityLabel={t}
				isSelected={value}
				onSelectedChange={onChange}
				isDisabled={disabled}
			/>
		</View>
	);
}

/** The website's select: the chosen option, a chevron, and the list in a popover. */
export function Select({
	value,
	options,
	onChange,
	label,
}: {
	value: string;
	options: readonly (readonly [string, string])[];
	onChange: (value: string) => void;
	label: string;
}) {
	const q = useQ();
	return (
		<View className="flex-row">
			<PickPill
				label={label}
				width={280}
				className="h-10 min-w-[180px] flex-row items-center justify-between gap-3 rounded-lg border border-border bg-surface px-3"
				pill={
					<>
						<Text
							numberOfLines={1}
							className="font-normal text-[14px] text-foreground"
						>
							{options.find(([k]) => k === value)?.[1] ?? value}
						</Text>
						<Icon
							name="solar:alt-arrow-down-linear"
							size={14}
							color={q.text2}
						/>
					</>
				}
				items={options.map(([k, n]) => ({ id: k, name: n, on: k === value }))}
				onPick={onChange}
			/>
		</View>
	);
}

/** Colour dots to pick from, the chosen one ringed (with a tick when `checkmark`). */
export function Swatches({
	colors,
	value,
	onPick,
	label,
	size = 26,
	checkmark,
}: {
	colors: readonly (readonly [string, string])[];
	value: string | null;
	onPick: (key: string) => void;
	label: string;
	size?: number;
	checkmark?: boolean;
}) {
	const foreground = useThemeColor("foreground");
	return (
		<View accessibilityLabel={label} className="flex-row flex-wrap gap-2.5">
			{colors.map(([key, color]) => {
				const on = key === value;
				return (
					<Pressable
						key={key}
						accessibilityRole="radio"
						accessibilityState={{ selected: on }}
						accessibilityLabel={key}
						onPress={() => onPick(key)}
						className="items-center justify-center rounded-full"
						style={{
							width: size + 6,
							height: size + 6,
							borderWidth: 2,
							borderColor: on ? foreground : "transparent",
						}}
					>
						<View
							className="items-center justify-center rounded-full"
							style={{ width: size, height: size, backgroundColor: color }}
						>
							{on && checkmark && (
								<Icon name="tick" size={size * 0.55} color="#fff" />
							)}
						</View>
					</Pressable>
				);
			})}
		</View>
	);
}
