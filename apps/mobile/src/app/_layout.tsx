import "../global.css";
import { useFonts } from "expo-font";
import { Redirect, router, Stack, usePathname, useSegments } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { HeroUINativeProvider, Spinner, useThemeColor } from "heroui-native";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { useUniwind } from "uniwind";
import { trackScreen, trackUser } from "@/lib/analytics";
import { WORKSPACES } from "@zadaci/shared/graphql/operations";
import { graphql } from "@/lib/api";
import { authClient } from "@/lib/auth";
import { openTappedNotifications, registerForPush } from "@/lib/push";
import { keepDataOf } from "@/lib/db";
import { clearQueryCache } from "@/lib/query";
import {
	chooseWorkspace,
	openSaved,
	setHasWorkspace,
	useHasWorkspace,
} from "@/lib/workspaces";
import { introSeen } from "@/lib/intro";
import { pendingCode } from "@/lib/pending-code";
import {
	loadInvite,
	pendingInvite,
	rememberInvite,
} from "@/lib/pending-invite";
import { loadTheme } from "@/lib/theme";
import { SyncPill } from "@/workspace/refresh";
import { Toaster } from "@/toast";
import { UpdatePrompt } from "@/update-prompt";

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
				<UpdatePrompt />
				<Toaster />
				<SyncPill />
			</HeroUINativeProvider>
		</GestureHandlerRootView>
	);
}

const SIGNED_OUT = ["welcome", "sign-in", "verify", "two-factor"];

/** Signed out: the welcome screens on first launch, then sign-in. Signed in: everything else. */
function Gate() {
	const session = authClient.useSession();
	const [seen, setSeen] = useState<boolean>();
	// a code emailed before Android closed the app: back to the code screen
	const [codeFor, setCodeFor] = useState<string | null>(null);
	// the theme picked before comes back before the first screen shows
	useEffect(
		() =>
			void loadTheme()
				.then(() => Promise.all([introSeen(), pendingCode(), loadInvite()]))
				.then(([intro, email]) => {
					setCodeFor(email);
					setSeen(intro);
				}),
		[],
	);
	const segments = useSegments();
	// the route pattern, e.g. /p/[id]: which screens get used, not whose
	const route = `/${segments.join("/")}`;
	useEffect(() => trackScreen(route), [route]);
	// an invite link opened signed out is sent to sign-in before its screen shows: keep it here
	const pathname = usePathname();
	useEffect(() => {
		const code = /^\/join\/([^/]+)$/.exec(pathname)?.[1];
		if (code) rememberInvite(code);
	}, [pathname]);
	const userId = session.data?.user.id ?? null;
	useEffect(() => trackUser(userId), [userId]);
	// signed in: this phone gets pushes (unless turned off here), and a tapped one opens its page
	useEffect(() => {
		if (!userId) return;
		void registerForPush().catch(() => {});
		return openTappedNotifications();
	}, [userId]);
	// another account (or none) never sees the last one's data
	useEffect(() => {
		clearQueryCache();
		keepDataOf(userId);
	}, [userId]);
	// a new account has no workspace yet: it sets one up first, as on the website
	const hasWorkspace = useHasWorkspace();
	useEffect(() => {
		setHasWorkspace(undefined);
		if (!userId) return;
		void openSaved();
		graphql(WORKSPACES)
			.then((d) => chooseWorkspace(d.workspaces.map((w) => w.slug)))
			// offline or the server's down: don't hold the app up over it
			.catch(() => setHasWorkspace(true));
	}, [userId]);
	const { theme } = useUniwind();
	const background = useThemeColor("background");

	// the spinner is for opening the app only: the session is checked again whenever the app comes
	// back to the front, and swapping the screens out then would lose where you were
	const starting = session.isPending || seen === undefined;
	const [started, setStarted] = useState(false);
	useEffect(() => {
		if (!starting) setStarted(true);
	}, [starting]);
	useEffect(() => {
		if (!started || !codeFor) return;
		setCodeFor(null);
		// on top of sign-in, so back still goes there
		if (!session.data)
			router.push({ pathname: "/verify", params: { email: codeFor } });
	}, [started, codeFor, session.data]);

	if ((!started && starting) || (session.data && hasWorkspace === undefined))
		return (
			<View className="flex-1 items-center justify-center bg-background">
				<Spinner />
			</View>
		);
	const signedOutPage = SIGNED_OUT.includes(segments[0] ?? "");
	if (!session.data && !signedOutPage)
		return <Redirect href={seen ? "/sign-in" : "/welcome"} />;
	// an invite link opened before signing in comes first: joining it is a workspace too
	const invite = pendingInvite();
	if (session.data && signedOutPage)
		return (
			<Redirect
				href={invite ? `/join/${invite}` : hasWorkspace ? "/" : "/onboarding"}
			/>
		);
	if (
		session.data &&
		!hasWorkspace &&
		segments[0] !== "onboarding" &&
		segments[0] !== "join"
	)
		return <Redirect href="/onboarding" />;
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
				<Stack.Screen
					name="search"
					options={{ animation: "fade_from_bottom" }}
				/>
				<Stack.Screen name="zad" options={{ animation: "slide_from_bottom" }} />
				{/* the sheet draws its own backdrop and slide, over the page it was opened from */}
				<Stack.Screen
					name="new-task"
					options={{
						presentation: "transparentModal",
						animation: "none",
						contentStyle: { backgroundColor: "transparent" },
					}}
				/>
				<Stack.Screen
					name="new-project"
					options={{
						presentation: "transparentModal",
						animation: "none",
						contentStyle: { backgroundColor: "transparent" },
					}}
				/>
			</Stack>
		</>
	);
}
