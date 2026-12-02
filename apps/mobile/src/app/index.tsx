import { Button, Spinner, useThemeColor } from "heroui-native";
import { useState } from "react";
import { Image, Text, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon } from "@/icons";
import { toast } from "@zadaci/shared/lib/toast";
import { authClient, signOut } from "@/lib/auth";

/** Signed in. shortcut: a greeting only until the workspace screens come to the app. */
export default function Home() {
	const insets = useSafeAreaInsets();
	const { data } = authClient.useSession();
	const foreground = useThemeColor("foreground");
	const [leaving, setLeaving] = useState(false);
	async function leave() {
		setLeaving(true);
		const error = await signOut();
		if (error) {
			setLeaving(false);
			return toast.error("Couldn't sign out", { desc: error });
		}
		toast.success("Signed out");
	}
	const user = data?.user;
	const first = user?.name.split(" ")[0] ?? "there";
	return (
		<View
			className="flex-1 justify-center gap-6 bg-background px-6"
			style={{ paddingTop: insets.top, paddingBottom: insets.bottom + 24 }}
		>
			<Animated.View
				entering={FadeIn.duration(320)}
				className="size-20 overflow-hidden rounded-full bg-accent"
			>
				{user?.image ? (
					<Image
						source={{ uri: user.image }}
						style={{ width: 80, height: 80 }}
					/>
				) : (
					<Text className="m-auto font-bold text-3xl text-accent-foreground">
						{first[0]?.toUpperCase()}
					</Text>
				)}
			</Animated.View>
			<Animated.View
				entering={FadeIn.delay(80).duration(320)}
				className="gap-2"
			>
				<Text
					className="font-display text-[28px] leading-[32px] text-foreground"
					style={{ letterSpacing: -1.1 }}
				>
					{`You're in,\n${first}.`}
				</Text>
				<Text className="font-normal text-base leading-6 text-muted">
					Signed in as {user?.email}. Your workspaces are coming to the app
					next.
				</Text>
			</Animated.View>
			<Animated.View entering={FadeIn.delay(160).duration(320)}>
				<Button
					variant="outline"
					size="lg"
					onPress={leave}
					isDisabled={leaving}
				>
					{leaving ? (
						<Spinner />
					) : (
						<Icon name="logOut" size={18} color={foreground} />
					)}
					<Button.Label>{leaving ? "Signing out…" : "Sign out"}</Button.Label>
				</Button>
			</Animated.View>
		</View>
	);
}
