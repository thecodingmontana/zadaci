import { router, useLocalSearchParams } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import {
	Button,
	Input,
	Label,
	Spinner,
	TextField,
	useThemeColor,
} from "heroui-native";
import { useState } from "react";
import { Pressable, Text } from "react-native";
import { SignInArt } from "@/auth-art";
import { AuthShell, Fine, FormError } from "@/auth-shell";
import { GoogleLogo, Icon } from "@/icons";
import {
	authClient,
	authError,
	refreshSession,
	signInWithGoogle,
} from "@/lib/auth";
import { SITE_URL } from "@/lib/config";
import { signInWithPasskey, usePasskeys } from "@/lib/passkey";

/** Sign in, or make an account the first time: Google, or a code sent to your email. */
export default function SignIn() {
	const params = useLocalSearchParams<{ email?: string; expired?: string }>();
	const onAccent = useThemeColor("accent-foreground");
	const foreground = useThemeColor("foreground");
	const passkeys = usePasskeys();
	const muted = useThemeColor("muted");
	// as on the website: "Continue with email" swaps the buttons for the email step
	const [withEmail, setWithEmail] = useState(params.email === "1");
	const [email, setEmail] = useState("");
	const [busy, setBusy] = useState<"google" | "email" | "passkey" | null>(null);
	const [error, setError] = useState<string | null>(
		params.expired
			? "Your sign-in timed out before the second step. Sign in again."
			: null,
	);
	const valid = /^\S+@\S+\.\S+$/.test(email.trim());

	async function google() {
		setBusy("google");
		setError(null);
		const result = await signInWithGoogle().catch(
			(e: Error) => e.message || "Couldn't reach Google. Try again.",
		);
		setBusy(null);
		if (result === "signed-in") return refreshSession();
		if (result === "two-factor") return router.push("/two-factor");
		if (result !== "cancelled") setError(result);
	}

	async function passkey() {
		setBusy("passkey");
		setError(null);
		const result = await signInWithPasskey();
		setBusy(null);
		if (result === null) return refreshSession();
		if (result === "unavailable") {
			passkeys.giveUp();
			return setError(
				"Passkeys don't work on this phone yet. Continue with Google or your email.",
			);
		}
		if (result !== "cancelled") setError(result);
	}

	async function send() {
		if (!valid || busy) return;
		setBusy("email");
		setError(null);
		const address = email.trim().toLowerCase();
		const { error } = await authClient.emailOtp.sendVerificationOtp({
			email: address,
			type: "sign-in",
		});
		setBusy(null);
		if (error) return setError(authError(error));
		router.push({ pathname: "/verify", params: { email: address } });
	}

	return (
		<AuthShell
			art={<SignInArt />}
			eyebrow="Welcome to Zadaci"
			title={"Sign in to your workspace."}
			lead="New here? Your account is made the first time you sign in."
			footer={
				<Fine>
					By continuing you agree to the{" "}
					<Text
						className="underline"
						onPress={() => WebBrowser.openBrowserAsync(`${SITE_URL}/terms`)}
					>
						terms
					</Text>{" "}
					and the{" "}
					<Text
						className="underline"
						onPress={() => WebBrowser.openBrowserAsync(`${SITE_URL}/privacy`)}
					>
						privacy policy
					</Text>
					.
				</Fine>
			}
		>
			{withEmail ? (
				<>
					<TextField isInvalid={Boolean(error)}>
						<Label>Email</Label>
						<Input
							value={email}
							onChangeText={setEmail}
							placeholder="you@example.com"
							keyboardType="email-address"
							autoCapitalize="none"
							autoComplete="email"
							autoFocus
							textContentType="emailAddress"
							returnKeyType="send"
							onSubmitEditing={send}
						/>
					</TextField>
					<FormError message={error} />
					<Button size="lg" onPress={send} isDisabled={!valid || busy !== null}>
						{busy === "email" ? (
							<Spinner color={onAccent} />
						) : (
							<>
								<Icon name="mail" size={18} color={onAccent} />
								<Button.Label>Email me a code</Button.Label>
							</>
						)}
					</Button>
					<Text className="text-center font-normal text-xs text-muted">
						We'll email you a code that signs you in. No password needed.
					</Text>
					<Pressable
						accessibilityRole="button"
						onPress={() => {
							setWithEmail(false);
							setError(null);
						}}
						hitSlop={8}
						className="flex-row items-center justify-center gap-1"
					>
						<Icon name="arrowLeft" size={14} color={muted} />
						<Text className="font-normal text-sm text-muted">
							Other ways to sign in
						</Text>
					</Pressable>
				</>
			) : (
				<>
					<Button
						variant="outline"
						size="lg"
						onPress={google}
						isDisabled={busy !== null}
					>
						{busy === "google" ? <Spinner /> : <GoogleLogo />}
						<Button.Label>Continue with Google</Button.Label>
					</Button>
					<Button size="lg" onPress={() => setWithEmail(true)}>
						<Icon name="mail" size={18} color={onAccent} />
						<Button.Label>Continue with email</Button.Label>
					</Button>
					{passkeys.usable && (
						<Button
							variant="outline"
							size="lg"
							onPress={passkey}
							isDisabled={busy !== null}
						>
							{busy === "passkey" ? (
								<Spinner />
							) : (
								<Icon name="key" size={18} color={foreground} />
							)}
							<Button.Label>Sign in with a passkey</Button.Label>
						</Button>
					)}
					<FormError message={error} />
				</>
			)}
		</AuthShell>
	);
}
