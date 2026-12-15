import { useThemeColor } from "heroui-native";
import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { MY_WEEK } from "@zadaci/shared/graphql/operations";
import { weekLines } from "@zadaci/shared/lib/badges";
import { localDay } from "@zadaci/shared/lib/streak";
import { Icon } from "@/icons";
import { useQuery } from "@/lib/query";
import * as SecureStore from "@/lib/storage";
import { useQ } from "./task-bits";
import { useNow } from "@/lib/now";

/** Monday's "Your week" on Home (the website's WeekCard): last week's work, until you close it. */
export function WeekCard({ slug }: { slug: string | null }) {
	const q = useQ();
	const accent = useThemeColor("accent");
	const fg = useThemeColor("foreground");
	const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
	const today = localDay(tz);
	const monday = useNow().getDay() === 1;
	const key = `week-closed-${slug}`;
	const [closed, setClosed] = useState<string | null>(null);
	useEffect(() => {
		SecureStore.getItemAsync(key)
			.then((v) => setClosed(v ?? ""))
			.catch(() => setClosed(""));
	}, [key]);
	const open = monday && closed !== null && closed !== today;
	const week = useQuery(MY_WEEK, open && slug ? { slug, tz } : null).data
		?.workspace?.myWeek;
	const lines = week ? weekLines(week) : [];
	if (!open || !lines.length) return null;
	return (
		<View
			className="flex-row items-center gap-3 rounded-2xl border py-3 pr-2 pl-4"
			style={{ borderColor: `${accent}38`, backgroundColor: `${accent}12` }}
		>
			<Icon name="solar:cup-star-bold" size={20} color={accent} />
			<View className="flex-1">
				<Text className="font-semibold text-[15px]" style={{ color: fg }}>
					Your week
				</Text>
				<Text className="mt-0.5 text-[13px]" style={{ color: q.text2 }}>
					{lines.join(" · ")}
				</Text>
			</View>
			<Pressable
				accessibilityRole="button"
				accessibilityLabel="Close your week"
				hitSlop={8}
				className="p-2"
				onPress={() => {
					setClosed(today);
					SecureStore.setItemAsync(key, today).catch(() => {});
				}}
			>
				<Icon name="solar:close-circle-linear" size={18} color={q.text3} />
			</Pressable>
		</View>
	);
}
