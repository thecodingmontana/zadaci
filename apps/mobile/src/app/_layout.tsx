import "../global.css";
import { Sentry } from "@/lib/sentry";
import { useFonts } from "expo-font";
import {
	type ErrorBoundaryProps,
	Redirect,
	router,
	Stack,
	usePathname,
	useSegments,
} from "expo-router";
import { StatusBar } from "expo-status-bar";
import { HeroUINativeProvider, Spinner, useThemeColor } from "heroui-native";
import { useEffect, useRef, useState } from "react";
import {
	Pressable,
	ScrollView,
	Text,
	useColorScheme,
	View,
} from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { useUniwind } from "uniwind";
import { trackScreen, trackUser } from "@/lib/analytics";
import { WORKSPACES } from "@zadaci/shared/graphql/operations";
import { graphql } from "@/lib/api";
import { authClient } from "@/lib/auth";
import { openTappedNotifications, registerForPush } from "@/lib/push";
import { handlePushActions } from "@/lib/push-actions";
import { keepDataOf } from "@/lib/db";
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
import { LooksLayer } from "@/workspace/looks-layer";
import { UpdatePrompt } from "@/update-prompt";

/**
 * Anything that throws while the app draws lands here instead of closing the app: what went wrong,
 * to screenshot and send, and a way to try again. Plain views: the theme may be what broke.
 */
function ErrorScreen({ error, retry }: ErrorBoundaryProps) {
	const dark = useColorScheme() === "dark";
	const fg = dark ? "#f4f2ee" : "#1c1b19";
	const muted = dark ? "#b5b2ab" : "#57544e";
	return (
		<ScrollView
			style={{ flex: 1, backgroundColor: dark ? "#1c1b19" : "#faf9f7" }}
			contentContainerStyle={{ padding: 24, paddingTop: 80, gap: 14 }}
		>
			<Text style={{ color: fg, fontSize: 22, fontWeight: "600" }}>
				Zadaci hit a problem
			</Text>
			<Text style={{ color: muted, fontSize: 15, lineHeight: 21 }}>
				Please send a screenshot of this page to the developer, then try again.
			</Text>
			<Text
				selectable
				style={{ color: fg, fontSize: 13, fontFamily: "monospace" }}
			>
				{`${error.name}: ${error.message}\n\n${error.stack ?? ""}`.slice(
					0,
					4000,
				)}
			</Text>
			<Pressable
				accessibilityRole="button"
				onPress={retry}
				style={{
					alignSelf: "flex-start",
					backgroundColor: "#ea5a32",
					borderRadius: 10,
					paddingHorizontal: 18,
					paddingVertical: 11,
				}}
			>
				<Text style={{ color: "#ffffff", fontSize: 15, fontWeight: "600" }}>
					Try again
				</Text>
			</Pressable>
		</ScrollView>
	);
}

// what the error screen caught is also reported to Sentry, with the screen it happened on
export const ErrorBoundary = Sentry.wrapExpoRouterErrorBoundary(ErrorScreen);

function RootLayout() {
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
				<LooksLayer />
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
		const stopOpening = openTappedNotifications();
		const stopActions = handlePushActions();
		return () => {
			stopOpening();
			stopActions();
		};
	}, [userId]);
	// another account (or none) never sees the last one's data
	useEffect(() => {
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
	// the session saved on the phone opens the app at once: the server only confirms it, and
	// offline or on a slow connection that wait is what kept the spinner up
	const starting = (session.isPending && !session.data) || seen === undefined;
	const [started, setStarted] = useState(false);
	if (!starting && !started) setStarted(true);
	// the code screen opens once, as soon as the app has started
	const sentToCode = useRef(false);
	useEffect(() => {
		if (!started || !codeFor || sentToCode.current) return;
		sentToCode.current = true;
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

export default Sentry.wrap(RootLayout);
