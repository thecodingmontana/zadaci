import { router, useLocalSearchParams } from "expo-router";
import {
	Button,
	Checkbox,
	ControlField,
	Input,
	InputOTP,
	Label,
	Spinner,
	TextField,
	useThemeColor,
} from "heroui-native";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { AuthShell, FormError } from "@/auth-shell";
import { Icon } from "@/icons";
import { authClient, authError, refreshSession } from "@/lib/auth";
import { signInWithPasskey, usePasskeys } from "@/lib/passkey";

/**
 * The second step, as on the website: the authenticator app's code, a backup code or a passkey.
 * `methods` is unknown after Google, so every one this phone can do shows then.
 */
export default function TwoFactor() {
	const { methods = "" } = useLocalSearchParams<{ methods?: string }>();
	const onAccent = useThemeColor("accent-foreground");
	const foreground = useThemeColor("foreground");
	const muted = useThemeColor("muted");
	const [backup, setBackup] = useState(false);
	const [code, setCode] = useState("");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [trustDevice, setTrustDevice] = useState(false);
	const hasTotp = !methods || methods.includes("totp");
	const passkeys = usePasskeys();
	const hasPasskey =
		passkeys.usable && (!methods || methods.includes("passkey"));

	async function passkey() {
		setBusy(true);
		setError(null);
		const result = await signInWithPasskey();
		setBusy(false);
		if (result === null) return refreshSession();
		if (result === "unavailable") {
			passkeys.giveUp();
			return setError(
				hasTotp
					? "Passkeys don't work on this phone yet. Use your authenticator app or a backup code."
					: "Passkeys don't work on this phone yet.",
			);
		}
		if (result !== "cancelled") setError(result);
	}

	async function check(value: string) {
		setBusy(true);
		setError(null);
		const { error } = backup
			? await authClient.twoFactor.verifyBackupCode({
					code: value.trim(),
					trustDevice,
				})
			: await authClient.twoFactor.verifyTotp({ code: value, trustDevice });
		setBusy(false);
		if (error) {
			setCode("");
			// the sign-in this step belongs to has run out (as the website): start again
			if ((error as { code?: string }).code === "INVALID_TWO_FACTOR_COOKIE")
				return router.replace({
					pathname: "/sign-in",
					params: { expired: "1" },
				});
			return setError(
				/INVALID(_BACKUP)?_CODE/.test((error as { code?: string }).code ?? "")
					? "That code didn't work. Check it and try again."
					: authError(error),
			);
		}
		refreshSession();
	}

	// after Google there's no screen behind this one: a way out, to sign in another way
	const backToSignIn = (
		<Pressable
			accessibilityRole="button"
			onPress={() => router.replace("/sign-in")}
			hitSlop={8}
			className="flex-row items-center justify-center gap-1"
		>
			<Icon name="arrowLeft" size={14} color={muted} />
			<Text className="font-normal text-sm text-muted">Back to sign in</Text>
		</Pressable>
	);

	const passkeyButton = (label: string) => (
		<Button variant="outline" size="lg" onPress={passkey} isDisabled={busy}>
			<Icon name="key" size={18} color={foreground} />
			<Button.Label>{label}</Button.Label>
		</Button>
	);

	// a passkey is this account's only second step: backup codes come only with an authenticator
	// app, so there is nothing else to offer
	if (!hasTotp)
		return (
			<AuthShell
				eyebrow="Two-step verification"
				title={"Confirm it's you."}
				lead={
					hasPasskey
						? "Confirm it's you with the passkey you set up for Zadaci."
						: "Your second step is a passkey, which this phone can't use. Sign in at zadaci.vercel.app, or add an authenticator app in your account settings there."
				}
			>
				{hasPasskey && passkeyButton("Continue with your passkey")}
				<FormError message={error} />
				{backToSignIn}
			</AuthShell>
		);

	return (
		<AuthShell
			eyebrow="Two-step verification"
			title={backup ? "Use a backup code." : "One more code."}
			lead={
				backup
					? "Enter one of the backup codes you saved when you turned this on."
					: "Enter the 6-digit code from your authenticator app."
			}
		>
			{backup ? (
				<>
					<TextField isInvalid={Boolean(error)}>
						<Label>Backup code</Label>
						<Input
							value={code}
							onChangeText={setCode}
							autoCapitalize="none"
							autoCorrect={false}
							autoFocus
							onSubmitEditing={() => code.trim() && check(code)}
						/>
					</TextField>
					<FormError message={error} />
					<Button
						size="lg"
						onPress={() => check(code)}
						isDisabled={!code.trim() || busy}
					>
						{busy ? (
							<Spinner color={onAccent} />
						) : (
							<Button.Label>Verify</Button.Label>
						)}
					</Button>
				</>
			) : (
				<>
					<View className="items-center">
						<InputOTP
							maxLength={6}
							value={code}
							onChange={setCode}
							onComplete={check}
							isInvalid={Boolean(error)}
							isDisabled={busy}
							textInputProps={{
								autoFocus: true,
								textContentType: "oneTimeCode",
							}}
						>
							<InputOTP.Group>
								<InputOTP.Slot index={0} className="w-10" />
								<InputOTP.Slot index={1} className="w-10" />
								<InputOTP.Slot index={2} className="w-10" />
							</InputOTP.Group>
							<InputOTP.Separator />
							<InputOTP.Group>
								<InputOTP.Slot index={3} className="w-10" />
								<InputOTP.Slot index={4} className="w-10" />
								<InputOTP.Slot index={5} className="w-10" />
							</InputOTP.Group>
						</InputOTP>
					</View>
					<FormError message={error} />
					{busy && <Spinner className="self-center" />}
				</>
			)}
			<ControlField isSelected={trustDevice} onSelectedChange={setTrustDevice}>
				<ControlField.Indicator>
					<Checkbox />
				</ControlField.Indicator>
				<Label>Trust this phone for 30 days</Label>
			</ControlField>
			{hasPasskey && passkeyButton("Use a passkey instead")}
			<Button
				variant="ghost"
				size="sm"
				onPress={() => {
					setBackup(!backup);
					setCode("");
					setError(null);
				}}
			>
				{backup
					? "Use your authenticator app instead"
					: "Use a backup code instead"}
			</Button>
			{backToSignIn}
		</AuthShell>
	);
}
