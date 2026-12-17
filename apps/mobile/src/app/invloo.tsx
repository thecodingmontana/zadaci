import { router, useLocalSearchParams } from "expo-router";
import { useEffect } from "react";
import { View } from "react-native";
import { finishInvloo } from "@/lib/invloo";

/** zadaci://invloo: Invloo's answer when the app opens from it, then back to where you were. */
export default function InvlooReturn() {
	const p = useLocalSearchParams<{
		code?: string;
		state?: string;
		error?: string;
	}>();
	useEffect(() => {
		let here = true;
		const url = new URL("zadaci://invloo");
		if (p.code) url.searchParams.set("code", p.code);
		if (p.state) url.searchParams.set("state", p.state);
		// the swap finishes either way; only this screen, while still open, steps back
		void finishInvloo(url.toString()).finally(() => {
			if (here) router.canGoBack() ? router.back() : router.replace("/");
		});
		return () => {
			here = false;
		};
	}, [p.code, p.state]);
	return <View className="flex-1 bg-background" />;
}
