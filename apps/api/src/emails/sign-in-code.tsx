import { Text } from "@react-email/components";
import { EmailShell } from "./_shell";

// The 6-digit code the mobile app asks for when someone signs in with their email. Preview it with
// `pnpm email`.

export type SignInCodeProps = {
	code: string;
	baseUrl: string;
	minutes: number;
};

export default function SignInCode({
	code,
	baseUrl,
	minutes,
}: SignInCodeProps) {
	return (
		<EmailShell
			preview={`${code} is your Zadaci sign-in code`}
			baseUrl={baseUrl}
		>
			<Text className="mt-6 mb-0 text-[22px] leading-[30px] font-semibold text-[#0a0a0a]">
				Your sign-in code
			</Text>
			<Text className="text-[15px] leading-6 text-[#57534e]">
				Enter this code in the Zadaci app. It works once and expires in{" "}
				{minutes} minutes.
			</Text>
			<Text className="my-6 text-[34px] leading-[40px] font-semibold tracking-[8px] text-[#0a0a0a]">
				{code}
			</Text>
			<Text className="text-[15px] leading-6 text-[#57534e]">
				If you didn't ask to sign in, you can safely ignore this email; nobody
				can sign in without this code.
			</Text>
		</EmailShell>
	);
}

SignInCode.PreviewProps = {
	code: "482913",
	baseUrl: "https://zadaci.vercel.app",
	minutes: 10,
} satisfies SignInCodeProps;
