import { Button, Hr, Link, Section, Text } from "@react-email/components";
import { EmailShell } from "./_shell";

// Ported from the old app's workspace-invite email. Preview it with `pnpm email`.

export type WorkspaceInviteProps = {
	sender: string;
	workspace: string;
	role: string;
	link: string;
	baseUrl: string;
};

export default function WorkspaceInvite({
	sender,
	workspace,
	role,
	link,
	baseUrl,
}: WorkspaceInviteProps) {
	return (
		<EmailShell
			preview={`${sender} invited you to ${workspace} on Zadaci`}
			baseUrl={baseUrl}
		>
			<Text className="mt-6 mb-0 text-[22px] leading-[30px] font-semibold text-[#0a0a0a]">
				Join {workspace} on Zadaci
			</Text>
			<Text className="text-[15px] leading-6 text-[#57534e]">
				<b className="text-[#0a0a0a]">{sender}</b> invited you to collaborate in
				the <b className="text-[#0a0a0a]">{workspace}</b> workspace as{" "}
				{role === "moderator" ? "an admin" : "a member"}.
			</Text>
			<Section className="my-6">
				<Button
					href={link}
					className="rounded-md bg-brand px-5 py-3 text-[15px] font-medium text-white"
				>
					Accept invitation
				</Button>
			</Section>
			<Text className="text-[15px] leading-6 text-[#57534e]">
				If you weren't expecting this invite, you can safely ignore this email.
			</Text>
			<Hr className="my-6 border-[#e7e5e4]" />
			<Text className="m-0 text-[13px] leading-5 text-[#a8a29e]">
				Button not working? Paste this link into your browser:
			</Text>
			<Link href={link} className="text-[13px] break-all text-brand">
				{link}
			</Link>
		</EmailShell>
	);
}

WorkspaceInvite.PreviewProps = {
	sender: "Olive Bishop",
	workspace: "Acme",
	role: "member",
	link: "https://zadaci.vercel.app/join/ABC123",
	baseUrl: "https://zadaci.vercel.app",
} satisfies WorkspaceInviteProps;
