import { router, useLocalSearchParams } from "expo-router";
import { Button, InputOTP, Spinner } from "heroui-native";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { AuthShell, Fine, FormError } from "@/auth-shell";
import { toast } from "@zadaci/shared/lib/toast";
import { authClient, authError, refreshSession } from "@/lib/auth";
import { forgetCodeSent, rememberCodeSent } from "@/lib/pending-code";

const WAIT = 30;

/** Step 2: the 6-digit code from the email. */
export default function Verify() {
	const { email } = useLocalSearchParams<{ email: string }>();
	const [code, setCode] = useState("");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);
	// seconds before "send a new code" can be tapped again
	const [wait, setWait] = useState(WAIT);
	useEffect(() => {
		if (wait <= 0) return;
		const timer = setTimeout(() => setWait(wait - 1), 1000);
		return () => clearTimeout(timer);
	}, [wait]);

	useEffect(() => void rememberCodeSent(email), [email]);

	async function check(otp: string) {
		setBusy(true);
		setError(null);
		const { data, error } = await authClient.signIn.emailOtp({ email, otp });
		setBusy(false);
		if (error) {
			setCode("");
			return setError(authError(error));
		}
		void forgetCodeSent();
		// the account has a second step
		const second = data as {
			twoFactorRedirect?: boolean;
			twoFactorMethods?: string[];
		} | null;
		if (second?.twoFactorRedirect)
			return router.replace({
				pathname: "/two-factor",
				params: { methods: (second.twoFactorMethods ?? []).join(",") },
			});
		refreshSession();
	}

	async function resend() {
		setError(null);
		const { error } = await authClient.emailOtp.sendVerificationOtp({
			email,
			type: "sign-in",
		});
		if (error) return setError(authError(error));
		setWait(WAIT);
		void rememberCodeSent(email);
		toast.success("A new code is on its way", { desc: email });
	}

	return (
		<AuthShell
			eyebrow="Check your email"
			title={"Enter the code we sent you."}
			lead={`It's on its way to ${email}, and works for 10 minutes.`}
			footer={<Fine>Can't find it? Look in spam, or wait a minute.</Fine>}
		>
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
						autoComplete: "sms-otp",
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
			<View className="flex-row justify-between">
				<Button variant="ghost" size="sm" onPress={() => router.back()}>
					Different email
				</Button>
				<Button
					variant="ghost"
					size="sm"
					onPress={resend}
					isDisabled={wait > 0}
				>
					{wait > 0 ? `Send again in ${wait}s` : "Send a new code"}
				</Button>
			</View>
		</AuthShell>
	);
}
