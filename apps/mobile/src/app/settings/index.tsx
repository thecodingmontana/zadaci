import { router } from "expo-router";
import { Text, View } from "react-native";
import { SECTIONS } from "@/settings/sections";
import { SettingsPage } from "@/settings/ui";
import { Group, Row } from "@/workspace/list";

/** Settings, grouped as the website's, in the More page's cards; each opens its own page. */
export default function Settings() {
	const groups = [...new Set(SECTIONS.map((s) => s.group))];
	return (
		<SettingsPage title="Settings">
			<Text
				className="mb-5 font-display text-[24px] leading-[28px] text-foreground"
				style={{ letterSpacing: -0.9 }}
			>
				Settings
			</Text>
			<View className="gap-5">
				{groups.map((g) => (
					<Group key={g} title={g}>
						{SECTIONS.filter((s) => s.group === g).map((s) => (
							<Row
								key={s.sec}
								icon={s.icon}
								label={s.label}
								onPress={() =>
									router.push({
										pathname: "/settings/[sec]",
										params: { sec: s.sec },
									})
								}
							/>
						))}
					</Group>
				))}
			</View>
		</SettingsPage>
	);
}
