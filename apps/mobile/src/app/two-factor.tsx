import { useLocalSearchParams } from "expo-router";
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
import { View } from "react-native";
import { AuthenticatorArt } from "@/auth-art";
import { AuthShell, FormError } from "@/auth-shell";
import { authClient, authError, refreshSession } from "@/lib/auth";

/**
 * The second step, as on the website: the authenticator app's code or a backup code. `methods`
 * is unknown after Google, so the authenticator app is assumed then.
 */
export default function TwoFactor() {
	const { methods = "" } = useLocalSearchParams<{ methods?: string }>();
	const onAccent = useThemeColor("accent-foreground");
	const [backup, setBackup] = useState(false);
	const [code, setCode] = useState("");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [trustDevice, setTrustDevice] = useState(false);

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
			return setError(authError(error));
		}
		refreshSession();
	}

	// a passkey is this account's only second step, and the app can't use passkeys yet
	if (methods && !methods.includes("totp"))
		return (
			<AuthShell
				art={<AuthenticatorArt />}
				eyebrow="Two-step verification"
				title={"Finish on the website."}
				lead="Your second step is a passkey, which the app can't use yet. Sign in at zadaci.vercel.app, or add an authenticator app in your account settings there."
			>
				{null}
			</AuthShell>
		);

	return (
		<AuthShell
			art={<AuthenticatorArt />}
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
								<InputOTP.Slot index={0} />
								<InputOTP.Slot index={1} />
								<InputOTP.Slot index={2} />
							</InputOTP.Group>
							<InputOTP.Separator />
							<InputOTP.Group>
								<InputOTP.Slot index={3} />
								<InputOTP.Slot index={4} />
								<InputOTP.Slot index={5} />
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
		</AuthShell>
	);
}
