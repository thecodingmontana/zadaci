import { Button, useThemeColor } from "heroui-native";
import { Image, Text, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon } from "@/icons";
import { toast } from "@zadaci/shared/lib/toast";
import { authClient } from "@/lib/auth";

/** Signed in. shortcut: a greeting only until the workspace screens come to the app. */
export default function Home() {
	const insets = useSafeAreaInsets();
	const { data } = authClient.useSession();
	const foreground = useThemeColor("foreground");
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
					className="font-display text-[32px] leading-[36px] text-foreground"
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
					onPress={() =>
						toast.promise(authClient.signOut(), {
							loading: "Signing out…",
							success: "Signed out",
							error: "Couldn't sign out",
						})
					}
				>
					<Icon name="logOut" size={18} color={foreground} />
					<Button.Label>Sign out</Button.Label>
				</Button>
			</Animated.View>
		</View>
	);
}
