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
} from "@react-email/components";
import type { ReactNode } from "react";

/** Every email's frame: the brand colour, the card, and the logo linking home (when given). */
export function EmailShell({
	preview,
	baseUrl,
	children,
}: {
	preview: string;
	baseUrl?: string;
	children: ReactNode;
}) {
	return (
		<Html lang="en">
			<Head />
			<Preview>{preview}</Preview>
			<Tailwind
				config={{
					presets: [pixelBasedPreset],
					theme: { extend: { colors: { brand: "#F97452" } } },
				}}
			>
				<Body className="bg-[#fafafa] py-8 font-sans">
					<Container className="mx-auto max-w-[560px] rounded-lg border border-solid border-[#e7e5e4] bg-white px-8 py-8">
						{baseUrl && (
							<Link href={baseUrl}>
								<Img
									src={`${baseUrl}/android-chrome-192x192.png`}
									alt="Zadaci"
									width="40"
									height="40"
									className="rounded-lg"
								/>
							</Link>
						)}
						{children}
					</Container>
				</Body>
			</Tailwind>
		</Html>
	);
}
