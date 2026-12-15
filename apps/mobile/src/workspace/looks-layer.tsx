import { SHOP_LOOKS } from "@zadaci/shared/lib/xp";
import { useEffect, useEffectEvent, useState } from "react";
import { StyleSheet, Text, useWindowDimensions, View } from "react-native";
import Animated, {
	Easing,
	useAnimatedStyle,
	useReducedMotion,
	useSharedValue,
	withTiming,
} from "react-native-reanimated";
import { iconPicked } from "@/lib/app-icon";
import { onCelebrate, useMyLooks } from "@/lib/looks";

// The coin-shop looks that live above every screen: confetti when a task is finished, and the
// launcher icon picked (lib/xp SHOP_LOOKS).

const COLORS = [
	"#f59e0b",
	"#ef4444",
	"#22c55e",
	"#3b82f6",
	"#a855f7",
	"#ec4899",
];
const PIECES = 48;
const MS = 1700;

export function LooksLayer() {
	const { looks } = useMyLooks();
	const reduce = useReducedMotion();
	const [bursts, setBursts] = useState<number[]>([]);
	useEffect(() => iconPicked(looks.appIcon), [looks.appIcon]);
	const look = (
		SHOP_LOOKS as Record<string, { kind: string; shapes?: readonly string[] }>
	)[looks.confetti ?? ""];
	const shapes = look?.kind === "confetti" ? look.shapes : undefined;
	const burst = useEffectEvent(() => {
		if (!shapes || reduce) return;
		const id = Date.now();
		setBursts((b) => [...b, id]);
		setTimeout(() => setBursts((b) => b.filter((x) => x !== id)), MS + 200);
	});
	useEffect(() => onCelebrate(() => burst()), []);
	if (!bursts.length || !shapes) return null;
	return (
		<View pointerEvents="none" style={StyleSheet.absoluteFill}>
			{bursts.map((id) =>
				Array.from({ length: PIECES }, (_, i) => (
					<Piece key={`${id}-${i}`} i={i} shapes={shapes} />
				)),
			)}
		</View>
	);
}

function Piece({ i, shapes }: { i: number; shapes: readonly string[] }) {
	const { width: W, height: H } = useWindowDimensions();
	const [p] = useState(() => ({
		angle: -Math.PI / 2 + (Math.random() - 0.5) * 1.6,
		speed: 0.55 + Math.random() * 0.4,
		spin: (Math.random() - 0.5) * 1080,
		size: 14 + Math.random() * 10,
	}));
	const t = useSharedValue(0);
	useEffect(() => {
		t.set(withTiming(1, { duration: MS, easing: Easing.out(Easing.quad) }));
	}, [t]);
	const style = useAnimatedStyle(() => {
		const k = t.get();
		const dx = Math.cos(p.angle) * p.speed * H * k;
		// up fast, then gravity pulls it back
		const dy = Math.sin(p.angle) * p.speed * H * k + H * 0.55 * k * k;
		return {
			opacity: k > 0.7 ? (1 - k) / 0.3 : 1,
			transform: [
				{ translateX: dx },
				{ translateY: dy },
				{ rotate: `${p.spin * k}deg` },
			],
		};
	});
	const color = COLORS[i % COLORS.length];
	const glyph = shapes.length ? shapes[i % shapes.length] : undefined;
	return (
		<Animated.View
			style={[{ position: "absolute", left: W / 2, top: H }, style]}
		>
			{glyph ? (
				<Text style={{ color, fontSize: p.size, lineHeight: p.size * 1.2 }}>
					{glyph}
				</Text>
			) : (
				<View
					style={{
						width: 8,
						height: 12,
						borderRadius: 2,
						backgroundColor: color,
					}}
				/>
			)}
		</Animated.View>
	);
}
