import type { ReactNode } from "react";
import { View } from "react-native";
import Svg, { Circle } from "react-native-svg";

/** The clock's ring, filling as the phase goes by (as the website's focus widget). */
export function Ring({
	size,
	stroke,
	done,
	color,
	track,
	children,
}: {
	size: number;
	stroke: number;
	done: number;
	color: string;
	track: string;
	children?: ReactNode;
}) {
	const r = (size - stroke) / 2;
	const c = 2 * Math.PI * r;
	return (
		<View
			style={{ width: size, height: size }}
			className="items-center justify-center"
		>
			<Svg
				width={size}
				height={size}
				style={{ position: "absolute", transform: [{ rotate: "-90deg" }] }}
			>
				<Circle
					cx={size / 2}
					cy={size / 2}
					r={r}
					stroke={track}
					strokeWidth={stroke}
					fill="none"
				/>
				<Circle
					cx={size / 2}
					cy={size / 2}
					r={r}
					stroke={color}
					strokeWidth={stroke}
					fill="none"
					strokeLinecap="round"
					strokeDasharray={c}
					strokeDashoffset={c * (1 - Math.min(1, Math.max(0, done)))}
				/>
			</Svg>
			{children}
		</View>
	);
}
