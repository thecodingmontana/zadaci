import * as WebBrowser from "expo-web-browser";
import { useThemeColor } from "heroui-native";
import { Linking, Pressable, Text, View } from "react-native";
import {
	APP_BUILT_WITH,
	MAKER,
	REPO_URL,
	SPONSOR_URL,
	SUPPORT_EMAIL,
} from "@zadaci/shared/lib/credits";
import { Icon, iconOf } from "@/icons";
import { SettingsPage } from "@/settings/ui";
import { Group, Row } from "@/workspace/list";
import { Avatar } from "@/workspace/parts";

const YEAR = new Date().getFullYear();

// GitHub Sponsors' pink, clear in both themes (the website's Credits uses the same)
const SPONSOR = "#db61a2";
const open = (url: string) => void WebBrowser.openBrowserAsync(url);

/** Credits, laid out as the website's (components/shell/credits.tsx), with the app's own stack by category. */
export default function Credits() {
	const muted = useThemeColor("muted");
	const foreground = useThemeColor("foreground");
	const background = useThemeColor("background");
	return (
		<SettingsPage title="Credits">
			<Text
				className="mb-5 font-display text-[24px] leading-[28px] text-foreground"
				style={{ letterSpacing: -0.9 }}
			>
				Credits
			</Text>
			<View className="gap-5">
				<Pressable
					accessibilityRole="link"
					accessibilityLabel={`Designed and built by ${MAKER.handle}`}
					onPress={() => open(MAKER.url)}
					className="flex-row items-center gap-3 rounded-2xl border border-border bg-surface p-4"
				>
					<Avatar name={MAKER.handle} image={MAKER.avatar} size={44} />
					<View className="min-w-0 flex-1">
						<Text className="font-normal text-xs text-muted">
							Designed and built by
						</Text>
						<Text className="font-semibold text-base text-foreground">
							{MAKER.handle}
						</Text>
					</View>
					<Icon name="solar:arrow-right-up-linear" size={16} color={muted} />
				</Pressable>

				<Pressable
					accessibilityRole="link"
					onPress={() => open(SPONSOR_URL)}
					className="flex-row items-center justify-center gap-2 rounded-2xl border border-border bg-surface px-4 py-3.5"
				>
					<Icon name="solar:heart-bold" size={18} color={SPONSOR} />
					<Text className="font-semibold text-sm text-foreground">
						Sponsor on GitHub
					</Text>
				</Pressable>

				{APP_BUILT_WITH.map((group) => (
					<View key={group.title} className="gap-2">
						<Text className="px-1 font-semibold text-xs uppercase tracking-[1px] text-muted">
							{group.title}
						</Text>
						<View
							className="flex-row flex-wrap"
							style={{ marginHorizontal: -3 }}
						>
							{group.items.map(([name, href, logo]) => (
								<View key={name} className="w-1/2" style={{ padding: 3 }}>
									<Pressable
										accessibilityRole="link"
										onPress={() => open(href)}
										className="h-11 flex-row items-center gap-2.5 rounded-xl border border-border bg-surface px-3"
									>
										{logo ? (
											<Icon name={iconOf(logo)} size={16} />
										) : (
											<View
												className="size-4 items-center justify-center rounded"
												style={{ backgroundColor: foreground }}
											>
												<Text
													className="font-bold"
													style={{ fontSize: 10, color: background }}
												>
													{name[0]}
												</Text>
											</View>
										)}
										<Text
											numberOfLines={1}
											className="min-w-0 flex-1 font-normal text-sm text-foreground"
										>
											{name}
										</Text>
									</Pressable>
								</View>
							))}
						</View>
					</View>
				))}

				<Group title="Help">
					<Row
						icon="hugeicons:github"
						label="Source code"
						external
						onPress={() => open(REPO_URL)}
					/>
					<Row
						icon="hugeicons:mail-01"
						label="Contact support"
						onPress={() =>
							void Linking.openURL(
								`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent("Zadaci support")}`,
							)
						}
					/>
				</Group>

				<Text className="text-center font-normal text-xs text-muted">
					Made with 💚 · © {YEAR} Zadaci
				</Text>
			</View>
		</SettingsPage>
	);
}
