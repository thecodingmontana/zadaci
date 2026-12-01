import {
	Body,
	Container,
	Head,
	Html,
	Img,
	Link,
	Preview,
	pixelBasedPreset,
	Tailwind,
	Text,
} from "@react-email/components";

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
		<Html lang="en">
			<Head />
			<Preview>{`${code} is your Zadaci sign-in code`}</Preview>
			<Tailwind config={{ presets: [pixelBasedPreset] }}>
				<Body className="bg-[#fafafa] py-8 font-sans">
					<Container className="mx-auto max-w-[560px] rounded-lg border border-solid border-[#e7e5e4] bg-white px-8 py-8">
						<Link href={baseUrl}>
							<Img
								src={`${baseUrl}/android-chrome-192x192.png`}
								alt="Zadaci"
								width="40"
								height="40"
								className="rounded-lg"
							/>
						</Link>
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
							If you didn't ask to sign in, you can safely ignore this email;
							nobody can sign in without this code.
						</Text>
					</Container>
				</Body>
			</Tailwind>
		</Html>
	);
}

SignInCode.PreviewProps = {
	code: "482913",
	baseUrl: "https://zadaci.vercel.app",
	minutes: 10,
} satisfies SignInCodeProps;
