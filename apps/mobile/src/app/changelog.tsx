import { useThemeColor } from "heroui-native";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import {
	AREA_LABEL,
	type Change,
	changesByDay,
	DAY_PREVIEW,
	DAYS_PAGE,
	fmtChangeDay,
	KIND_ICON,
	KIND_LABEL,
} from "@zadaci/shared/lib/changelog";
import { CHANGES } from "@zadaci/shared/lib/changelog.generated";
import { Icon, iconOf } from "@/icons";
import { SettingsPage } from "@/settings/ui";

const FILTERS = [
	["all", "Everything"],
	["app", "App"],
	["website", "Website"],
] as const;

/** What's new: the website's /changelog, everything shipped and fixed, newest first. */
export default function Changelog() {
	const [area, setArea] = useState<(typeof FILTERS)[number][0]>("all");
	const [days, setDays] = useState(DAYS_PAGE);
	const [open, setOpen] = useState<string[]>([]);
	const success = useThemeColor("success");
	const danger = useThemeColor("danger");
	const muted = useThemeColor("muted");
	// new in green, bug fixes in red, speed-ups in the muted ink, as tinted pills
	const tint: Record<Change["kind"], string> = {
		new: success,
		fixed: danger,
		faster: muted,
	};
	// "everywhere" changes belong to both the website and the app
	const shown = CHANGES.filter(
		(c) => area === "all" || c.area === area || c.area === "everywhere",
	);
	const byDay = changesByDay(shown);
	return (
		<SettingsPage title="What's new">
			<Text
				className="font-display text-[24px] leading-[28px] text-foreground"
				style={{ letterSpacing: -0.9 }}
			>
				What's new
			</Text>
			<Text className="mt-1 mb-4 font-normal text-sm text-muted">
				Everything we've shipped and fixed, newest first.
			</Text>
			<View className="mb-2 flex-row gap-2">
				{FILTERS.map(([id, label]) => (
					<Pressable
						key={id}
						accessibilityRole="button"
						accessibilityState={{ selected: area === id }}
						onPress={() => setArea(id)}
						className={`rounded-full border px-3.5 py-1.5 ${area === id ? "border-foreground bg-foreground" : "border-border bg-surface"}`}
					>
						<Text
							className={`font-medium text-xs ${area === id ? "text-background" : "text-foreground"}`}
						>
							{label}
						</Text>
					</Pressable>
				))}
			</View>
			{byDay.slice(0, days).map(({ date, items }) => (
				<View key={date} className="gap-3 border-t border-border py-5">
					<Text className="font-medium text-xs uppercase tracking-[1px] text-muted">
						{fmtChangeDay(date)}
					</Text>
					{(open.includes(date) ? items : items.slice(0, DAY_PREVIEW)).map(
						(c) => (
							<View key={c.title} className="flex-row items-start gap-3">
								<View
									className="h-5 w-[72px] flex-row items-center justify-center gap-1 rounded-md"
									style={{ backgroundColor: `${tint[c.kind]}1f` }}
								>
									<Icon
										name={iconOf(KIND_ICON[c.kind])}
										size={11}
										color={tint[c.kind]}
									/>
									<Text
										className="font-semibold text-[11px] leading-[14px]"
										style={{ color: tint[c.kind] }}
									>
										{KIND_LABEL[c.kind]}
									</Text>
								</View>
								<Text className="flex-1 font-normal text-sm leading-5 text-foreground">
									{c.title}
									{c.area !== "everywhere" && (
										<Text className="text-xs text-muted">
											{"  "}
											{AREA_LABEL[c.area]}
										</Text>
									)}
								</Text>
							</View>
						),
					)}
					{items.length > DAY_PREVIEW && (
						<MoreButton
							open={open.includes(date)}
							color={muted}
							onPress={() =>
								setOpen((o) =>
									o.includes(date) ? o.filter((d) => d !== date) : [...o, date],
								)
							}
							label={
								open.includes(date)
									? "Show less"
									: `View ${items.length - DAY_PREVIEW} more`
							}
						/>
					)}
				</View>
			))}
			{byDay.length > days && (
				<View className="border-t border-border pt-5">
					<MoreButton
						color={muted}
						onPress={() => setDays((d) => d + DAYS_PAGE)}
						label="View older changes"
					/>
				</View>
			)}
		</SettingsPage>
	);
}

function MoreButton({
	open,
	color,
	onPress,
	label,
}: {
	open?: boolean;
	color: string;
	onPress: () => void;
	label: string;
}) {
	return (
		<Pressable
			accessibilityRole="button"
			accessibilityState={{ expanded: open }}
			onPress={onPress}
			className="flex-row items-center gap-1 self-start py-1"
		>
			<Text className="font-medium text-sm" style={{ color }}>
				{label}
			</Text>
			<View style={{ transform: [{ rotate: open ? "180deg" : "0deg" }] }}>
				<Icon name="solar:alt-arrow-down-linear" size={14} color={color} />
			</View>
		</Pressable>
	);
}
