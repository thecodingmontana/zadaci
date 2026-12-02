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
// already working in it. Photos above, the task below with nothing over it; Olive mostly rests in
// the space between the photos and now and then taps the task to tick it off (or reopen it).
const TAP = { x: 76, y: 134, rot: -6 };
const ASIDE = { x: 120, y: 30, rot: 4 };

export function SignInArt() {
	const olive = useCursor(ASIDE.x, ASIDE.y);
	const beat = useBeat(true, 1600);
	const [done, setDone] = useState(false);
	useEffect(() => {
		// one beat on the task, two resting
		const tap = beat % 3 === 1;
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
		<View className="h-52 overflow-hidden rounded-2xl bg-accent/10">
			<View className="absolute top-4 left-4 -rotate-[6deg]">
				<Photo source={PHOTO.board} size={76} round={16} />
			</View>
			<View className="absolute top-3 right-4 rotate-[6deg]">
				<Photo source={PHOTO.whiteboard} size={70} round={16} />
			</View>
			<View className="absolute right-4 bottom-4 left-4">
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
