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
		const url = new URL("zadaci://invloo");
		if (p.code) url.searchParams.set("code", p.code);
		if (p.state) url.searchParams.set("state", p.state);
		void finishInvloo(url.toString()).finally(() =>
			router.canGoBack() ? router.back() : router.replace("/"),
		);
	}, [p.code, p.state]);
	return <View className="flex-1 bg-background" />;
}
