import { router } from "expo-router";
import { Text, View } from "react-native";
import { openOnWebsite } from "@/lib/website";
import { useWorkspace } from "@/lib/workspaces";
import { BUILT, SECTIONS } from "@/settings/sections";
import { SettingsPage } from "@/settings/ui";
import { Group, Row } from "@/workspace/list";

/** Settings, grouped as the website's, in the More page's cards; each opens its own page. */
export default function Settings() {
	const slug = useWorkspace();
	const groups = [...new Set(SECTIONS.map((s) => s.group))];
	return (
		<SettingsPage>
			<Text
				className="mb-5 font-display text-[26px] leading-[30px] text-foreground"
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
								external={!BUILT.has(s.sec)}
								onPress={() =>
									BUILT.has(s.sec)
										? router.push({
												pathname: "/settings/[sec]",
												params: { sec: s.sec },
											})
										: // shortcut: sections the app hasn't built yet open on the website
											openOnWebsite(`/w/${slug}/settings?sec=${s.sec}`)
								}
							/>
						))}
					</Group>
				))}
			</View>
		</SettingsPage>
	);
}
