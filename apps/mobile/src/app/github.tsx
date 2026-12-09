import { router, useLocalSearchParams } from "expo-router";
import { useEffect } from "react";
import { View } from "react-native";
import { finishGitHub } from "@/lib/github";

/** zadaci://github: GitHub's answer when the app opens from it, then back to where you were. */
export default function GitHubReturn() {
	const p = useLocalSearchParams<{ code?: string; state?: string }>();
	useEffect(() => {
		const url = new URL("zadaci://github");
		if (p.code) url.searchParams.set("code", p.code);
		if (p.state) url.searchParams.set("state", p.state);
		void finishGitHub(url.toString()).finally(() =>
			router.canGoBack() ? router.back() : router.replace("/"),
		);
	}, [p.code, p.state]);
	return <View className="flex-1 bg-background" />;
}
