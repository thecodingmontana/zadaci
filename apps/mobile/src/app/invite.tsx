import { router } from "expo-router";
import { Input, Label, TextField } from "heroui-native";
import { useState } from "react";
import { Text } from "react-native";
import { INVITE_MEMBERS, SHELL } from "@zadaci/shared/graphql/operations";
import { can } from "@zadaci/shared/lib/permissions";
import { toast } from "@zadaci/shared/lib/toast";
import { graphql } from "@/lib/api";
import { useQuery } from "@/lib/query";
import { useWorkspace } from "@/lib/workspaces";
import { FormScreen } from "@/workspace/form-screen";

const EMAIL = /^\S+@\S+\.\S+$/;

/** Invite people by email: members if you may invite members, otherwise guests. */
export default function Invite() {
	const slug = useWorkspace();
	const ws = useQuery(SHELL, slug ? { slug } : null).data?.workspace;
	const [text, setText] = useState("");
	const [busy, setBusy] = useState(false);
	const emails = text
		.split(/[\s,;]+/)
		.map((e) => e.trim().toLowerCase())
		.filter(Boolean);
	const bad = emails.find((e) => !EMAIL.test(e));
	const role = can(ws?.role, "inviteMembers") ? "member" : "guest";

	async function send() {
		if (!slug || !emails.length || bad) return;
		setBusy(true);
		try {
			await graphql(INVITE_MEMBERS, { slug, emails, role });
			toast.success(
				emails.length === 1 ? "Invite sent" : `${emails.length} invites sent`,
				{ desc: emails.join(", ") },
			);
			router.back();
		} catch (e) {
			setBusy(false);
			toast.error("Couldn't send the invites", { desc: (e as Error).message });
		}
	}

	return (
		<FormScreen
			title="Invite people"
			action={
				emails.length > 1 ? `Send ${emails.length} invites` : "Send invite"
			}
			busy={busy}
			disabled={!emails.length || !!bad || !ws}
			onSubmit={send}
		>
			<TextField isInvalid={!!bad}>
				<Label>Email addresses</Label>
				<Input
					value={text}
					onChangeText={setText}
					placeholder="pat@acme.com, sam@acme.com"
					keyboardType="email-address"
					autoCapitalize="none"
					autoCorrect={false}
					autoFocus
				/>
			</TextField>
			<Text className="font-normal text-xs text-muted">
				{bad
					? `${bad} isn't a valid email address.`
					: `Separate addresses with commas. They join as ${role === "member" ? "members" : "guests"} and get an email with a link.`}
			</Text>
		</FormScreen>
	);
}
