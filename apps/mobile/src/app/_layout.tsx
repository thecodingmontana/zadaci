import "../global.css";
import { useFonts } from "expo-font";
import { Redirect, Stack, useSegments } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { HeroUINativeProvider, Spinner, useThemeColor } from "heroui-native";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { useUniwind } from "uniwind";
import { trackScreen, trackUser } from "@/lib/analytics";
import { authClient } from "@/lib/auth";
import { introSeen } from "@/lib/intro";
import { Toaster } from "@/toast";

export default function RootLayout() {
	const [fontsReady] = useFonts({
		"Bricolage-Regular": require("../../assets/fonts/Bricolage-Regular.ttf"),
		"Bricolage-Medium": require("../../assets/fonts/Bricolage-Medium.ttf"),
		"Bricolage-SemiBold": require("../../assets/fonts/Bricolage-SemiBold.ttf"),
		"Bricolage-Bold": require("../../assets/fonts/Bricolage-Bold.ttf"),
		"Bricolage-Display": require("../../assets/fonts/Bricolage-Display.ttf"),
		"PlexMono-Medium": require("../../assets/fonts/PlexMono-Medium.ttf"),
	});
	if (!fontsReady) return null;
	return (
		<GestureHandlerRootView style={{ flex: 1 }}>
			<HeroUINativeProvider>
				<Gate />
				<Toaster />
			</HeroUINativeProvider>
		</GestureHandlerRootView>
	);
}

const SIGNED_OUT = ["welcome", "sign-in", "verify", "two-factor"];

/** Signed out: the welcome screens on first launch, then sign-in. Signed in: everything else. */
function Gate() {
	const session = authClient.useSession();
	const [seen, setSeen] = useState<boolean>();
	useEffect(() => void introSeen().then(setSeen), []);
	const segments = useSegments();
	// the route pattern, e.g. /p/[id]: which screens get used, not whose
	const route = `/${segments.join("/")}`;
	useEffect(() => trackScreen(route), [route]);
	const userId = session.data?.user.id ?? null;
	useEffect(() => trackUser(userId), [userId]);
	const { theme } = useUniwind();
	const background = useThemeColor("background");

	if (session.isPending || seen === undefined)
		return (
			<View className="flex-1 items-center justify-center bg-background">
				<Spinner />
			</View>
		);
	const signedOutPage = SIGNED_OUT.includes(segments[0] ?? "");
	if (!session.data && !signedOutPage)
		return <Redirect href={seen ? "/sign-in" : "/welcome"} />;
	if (session.data && signedOutPage) return <Redirect href="/" />;
	return (
		<>
			<StatusBar style={theme === "dark" ? "light" : "dark"} />
			<Stack
				screenOptions={{
					headerShown: false,
					contentStyle: { backgroundColor: background },
					animation: "slide_from_right",
				}}
			>
				<Stack.Screen name="welcome" options={{ animation: "fade" }} />
			</Stack>
		</>
	);
}
