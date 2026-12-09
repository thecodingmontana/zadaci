import {
	Body,
	Container,
	Head,
	Hr,
	Html,
	Img,
	Link,
	Preview,
	pixelBasedPreset,
	Section,
	Tailwind,
	Text,
} from "@react-email/components";

// Monday's "Your week": tasks finished, focus time, streak and new badges, per workspace.
// Preview it with `pnpm email`.

export type WeeklyRecapProps = {
	workspaces: { name: string; link: string; lines: string[] }[];
	settingsLink: string;
	baseUrl: string;
};

export default function WeeklyRecap({
	workspaces,
	settingsLink,
	baseUrl,
}: WeeklyRecapProps) {
	const summary = workspaces[0]?.lines[0] ?? "Your week in Zadaci";
	return (
		<Html lang="en">
			<Head />
			<Preview>{summary}</Preview>
			<Tailwind
				config={{
					presets: [pixelBasedPreset],
					theme: { extend: { colors: { brand: "#F97452" } } },
				}}
			>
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
						<Text className="mt-6 mb-0 text-[20px] leading-[28px] font-semibold text-[#0a0a0a]">
							Your week
						</Text>
						<Text className="mt-1 text-[13px] text-[#a8a29e]">
							The last seven days, Monday to Sunday
						</Text>
						{workspaces.map((w) => (
							<Section key={w.link} className="my-4">
								<Text className="mb-1 text-[13px] font-semibold text-[#a8a29e]">
									<Link href={w.link} className="text-[#a8a29e]">
										{w.name}
									</Link>
								</Text>
								{w.lines.map((line) => (
									<Text
										key={line}
										className="my-0 border-0 border-b border-solid border-[#f5f5f4] py-2 text-[15px] leading-6 text-[#0a0a0a]"
									>
										{line}
									</Text>
								))}
							</Section>
						))}
						<Hr className="my-6 border-[#e7e5e4]" />
						<Text className="m-0 text-[13px] leading-5 text-[#a8a29e]">
							You get this email on Monday mornings because the weekly recap is
							on.{" "}
							<Link href={settingsLink} className="text-brand">
								Turn it off
							</Link>
						</Text>
					</Container>
				</Body>
			</Tailwind>
		</Html>
	);
}

WeeklyRecap.PreviewProps = {
	workspaces: [
		{
			name: "Acme",
			link: "https://zadaci.vercel.app/w/acme",
			lines: [
				"12 tasks finished",
				"6h 15m of focus in 15 sessions",
				"A 9-day streak",
				"New badge: 7-day streak",
			],
		},
	],
	settingsLink: "https://zadaci.vercel.app/w/acme/settings?sec=notif-email",
	baseUrl: "https://zadaci.vercel.app",
} satisfies WeeklyRecapProps;
