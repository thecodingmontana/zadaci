import { Image, View } from "react-native";
import { accentPair, currentAccent } from "@/lib/theme";

// The launcher icon drawn as the phone shows it: the picked accent behind the Z (the adaptive
// icon's foreground fills 1.5× the visible square). Orange is the original icon's own colour.
export function AppLogo({ size, radius }: { size: number; radius: number }) {
	const accent = currentAccent();
	return (
		<View
			accessibilityIgnoresInvertColors
			style={{
				width: size,
				height: size,
				borderRadius: radius,
				overflow: "hidden",
				backgroundColor:
					accent === "orange" ? "#F97452" : accentPair(accent)[0],
				alignItems: "center",
				justifyContent: "center",
			}}
		>
			<Image
				source={require("../assets/android-icon-foreground.png")}
				style={{ width: size * 1.5, height: size * 1.5 }}
			/>
		</View>
	);
}
