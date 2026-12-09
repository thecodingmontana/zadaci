import { Hr, Text } from "@react-email/components";
import { EmailShell } from "./_shell";

// A bug report, idea or other feedback someone sent from the app (Send feedback). It goes to the
// support inbox; replying answers them. Preview it with `pnpm email`.

export type FeedbackEmailProps = {
	/** "Bug report", "Idea" or "Feedback" */
	kind: string;
	message: string;
	name: string;
	email: string;
	/** the page they were on, and their workspace */
	page: string | null;
	workspace: string | null;
	browser: string | null;
};

export default function FeedbackEmail({
	kind,
	message,
	name,
	email,
	page,
	workspace,
	browser,
}: FeedbackEmailProps) {
	return (
		<EmailShell preview={`${kind} from ${name}`}>
			<Text className="m-0 text-[20px] leading-[28px] font-semibold text-[#0a0a0a]">
				{kind} from {name}
			</Text>
			<Text className="mt-1 text-[13px] text-[#a8a29e]">
				{email} · reply to answer them
			</Text>
			<Text className="border-0 border-l-[3px] border-solid border-[#e7e5e4] pl-3 text-[15px] leading-6 whitespace-pre-wrap text-[#292524]">
				{message}
			</Text>
			<Hr className="my-6 border-[#e7e5e4]" />
			<Text className="m-0 text-[13px] leading-5 text-[#a8a29e]">
				{workspace ? `Workspace: ${workspace}` : "No workspace"}
				{page ? ` · Page: ${page}` : ""}
				{browser ? ` · ${browser}` : ""}
			</Text>
		</EmailShell>
	);
}

FeedbackEmail.PreviewProps = {
	kind: "Bug report",
	message: "The calendar skips a day when I drag a task across months.",
	name: "Olive Bishop",
	email: "olive@example.com",
	page: "/w/acme/calendar",
	workspace: "acme",
	browser: "Chrome on Windows",
} satisfies FeedbackEmailProps;
