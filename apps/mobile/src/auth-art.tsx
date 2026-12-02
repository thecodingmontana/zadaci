import { useEffect, useState } from "react";
import { View } from "react-native";
import {
	Hand,
	moveCursor,
	PHOTO,
	Photo,
	PLAYERS,
	pressCursor,
	TaskCard,
	TRAVEL,
	useBeat,
	useCursor,
} from "@/onboarding/parts";

// The sign-in screen's picture: a peek at the workspace you're about to open, with a teammate
// already working in it. Olive taps the task to tick it off (or reopen it), then steps aside.
const TAP = { x: 96, y: 104, rot: -6 };
const ASIDE = { x: 178, y: 34, rot: 4 };

export function SignInArt() {
	const olive = useCursor(200, 160);
	const beat = useBeat(true, 2200);
	const [done, setDone] = useState(false);
	useEffect(() => {
		const tap = beat % 2 === 0;
		const stop = tap ? TAP : ASIDE;
		moveCursor(olive, stop.x, stop.y, stop.rot);
		if (!tap) return;
		const t = setTimeout(() => {
			pressCursor(olive);
			setDone((d) => !d);
		}, TRAVEL);
		return () => clearTimeout(t);
	}, [beat, olive]);
	return (
		<View className="h-48 overflow-hidden rounded-2xl bg-accent/10">
			<View className="absolute top-[22px] left-[18px] -rotate-[8deg]">
				<Photo source={PHOTO.board} size={96} round={18} />
			</View>
			<View className="absolute top-[14px] right-4 rotate-[6deg]">
				<Photo source={PHOTO.whiteboard} size={86} round={18} />
			</View>
			<View className="absolute right-[54px] bottom-[18px] left-[70px]">
				<TaskCard
					title="Ship the new onboarding"
					taskKey="ZAD-12"
					labels={[{ name: "Frontend", color: "#3b82f6" }]}
					subtasks={done ? "5/5" : "4/5"}
					comments={6}
					done={done}
				/>
			</View>
			<Hand player={PLAYERS.olive} cursor={olive} />
		</View>
	);
}
