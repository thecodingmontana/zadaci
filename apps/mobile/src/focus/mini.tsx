import { router } from "expo-router";
import { useThemeColor } from "heroui-native";
import { Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { fmtClock } from "@zadaci/shared/lib/time";
import { Icon } from "@/icons";
import { useFocus } from "@/lib/focus";
import { useQ } from "@/workspace/task-bits";
import { Ring } from "./ring";

/** The focus clock above the tab bar while something runs or is paused (the website's mini). */
export function FocusMini({ slug }: { slug: string | null }) {
	const f = useFocus(slug);
	const q = useQ();
	const insets = useSafeAreaInsets();
	const accent = useThemeColor("accent");
	const surface = useThemeColor("surface");
	const fg = useThemeColor("foreground");
	if (!f.phase) return null;
	const tint = f.phase === "break" ? q.blue : accent;
	return (
		<View
			pointerEvents="box-none"
			className="absolute right-3"
			style={{ bottom: insets.bottom + 72 }}
		>
			<View
				className="flex-row items-center gap-1.5 rounded-full py-1.5 pr-1.5 pl-2"
				style={{
					backgroundColor: surface,
					elevation: 6,
					shadowColor: "#000",
					shadowOpacity: 0.15,
					shadowRadius: 8,
					shadowOffset: { width: 0, height: 2 },
				}}
			>
				<Pressable
					accessibilityRole="button"
					accessibilityLabel={`${f.label} ${fmtClock(f.seconds)}${f.isPaused ? ", paused" : ""}. Open Focus`}
					onPress={() => router.push("/focus")}
					className="flex-row items-center gap-2 pr-1"
				>
					<Ring
						size={28}
						stroke={3}
						done={f.done}
						color={tint}
						track={q.surface2}
					/>
					<View>
						<Text
							className="font-semibold text-[15px]"
							style={{ color: fg, fontVariant: ["tabular-nums"] }}
						>
							{fmtClock(f.seconds)}
						</Text>
						<Text
							className="font-normal text-[11px]"
							style={{ color: q.text3 }}
						>
							{f.isPaused ? "Paused" : f.label}
						</Text>
					</View>
				</Pressable>
				<Pressable
					accessibilityRole="button"
					accessibilityLabel={f.isPaused ? "Resume" : "Pause"}
					disabled={f.busy}
					onPress={() => (f.isPaused ? f.play() : f.pause())}
					className="size-9 items-center justify-center rounded-full"
					style={{ backgroundColor: tint, opacity: f.busy ? 0.6 : 1 }}
				>
					<Icon
						name={f.isPaused ? "solar:play-bold" : "solar:pause-bold"}
						size={14}
						color="#fff"
					/>
				</Pressable>
			</View>
		</View>
	);
}
