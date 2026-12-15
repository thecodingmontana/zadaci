import { useId, type ReactNode } from "react";
import { View } from "react-native";
import Svg, { Circle, Defs, LinearGradient, Stop } from "react-native-svg";

/** The ring's width for an avatar of this size; the avatar inside shrinks by twice this. */
export const ringWidth = (size: number) => Math.max(2, Math.round(size * 0.08));

/** A coin-shop frame (lib/xp SHOP_LOOKS): a gradient ring around an avatar, same outer size. */
export function FrameRing({
	colors,
	size,
	children,
}: {
	colors: readonly string[];
	size: number;
	children: ReactNode;
}) {
	const id = useId();
	const w = ringWidth(size);
	const stops = colors.map((color, i) => ({
		color,
		offset: colors.length > 1 ? i / (colors.length - 1) : 0,
	}));
	return (
		<View
			style={{
				width: size,
				height: size,
				alignItems: "center",
				justifyContent: "center",
			}}
		>
			<Svg width={size} height={size} style={{ position: "absolute" }}>
				<Defs>
					<LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">
						{stops.map((st) => (
							<Stop key={st.offset} offset={st.offset} stopColor={st.color} />
						))}
					</LinearGradient>
				</Defs>
				<Circle
					cx={size / 2}
					cy={size / 2}
					r={(size - w) / 2}
					stroke={`url(#${id})`}
					strokeWidth={w}
					fill="none"
				/>
			</Svg>
			{children}
		</View>
	);
}
