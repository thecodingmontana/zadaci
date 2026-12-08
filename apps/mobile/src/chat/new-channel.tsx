import {
	Button,
	Checkbox,
	ControlField,
	Label,
	Spinner,
	useThemeColor,
} from "heroui-native";
import { useState } from "react";
import { Modal, ScrollView, Text, TextInput, View } from "react-native";
import {
	CHAT_LINK_OPTIONS,
	type ChatChannel,
	CREATE_CHAT_CHANNEL,
} from "@zadaci/shared/graphql/chat-operations";
import type { SettingsMember } from "@zadaci/shared/graphql/operations";
import { toast } from "@zadaci/shared/lib/toast";
import { graphql } from "@/lib/api";
import { useQuery } from "@/lib/query";
import { Select } from "@/settings/ui";
import { Segments } from "@/workspace/parts";
import { Sheet } from "@/workspace/sheet";
import { Av, noOutline, useQ } from "@/workspace/task-bits";

// The website's "New channel" (components/chat/chat-view.tsx): a name, what it's for, what it's
// about (a project or a task), and, when private, who's in it.

type LinkKind = "none" | "project" | "task";

export function NewChannelSheet({
	slug,
	people,
	onClose,
	onCreated,
}: {
	slug: string;
	/** everyone else in the workspace, to add to a private one */
	people: SettingsMember[];
	onClose: () => void;
	/** the server made it: its row, with the id to open it by */
	onCreated: (channel: ChatChannel) => void;
}) {
	const q = useQ();
	const danger = useThemeColor("danger");
	const onAccent = useThemeColor("accent-foreground");
	const [name, setName] = useState("");
	const [topic, setTopic] = useState("");
	const [isPrivate, setPrivate] = useState(false);
	const [picked, setPicked] = useState<string[]>([]);
	const [linkKind, setLinkKind] = useState<LinkKind>("none");
	const [link, setLink] = useState("");
	const [busy, setBusy] = useState(false);
	const options = useQuery(
		CHAT_LINK_OPTIONS,
		linkKind === "none" ? null : { slug },
	).data?.workspace;
	const projectTitle = new Map(options?.projects.map((p) => [p.id, p.title]));
	const choices =
		linkKind === "task"
			? (options?.tasks ?? []).map((t) => ({
					id: t.id,
					name: t.name,
					label: `${t.name} · ${projectTitle.get(t.projectId) ?? ""}`,
				}))
			: (options?.projects ?? []).map((p) => ({
					id: p.id,
					name: p.title,
					label: p.title,
				}));

	// the server says the same (and slugs names the same way): there's only one #general
	const taken =
		name
			.trim()
			.toLowerCase()
			.replace(/\s+/g, "-")
			.replace(/[^a-z0-9_-]/g, "") === "general";

	const submit = async () => {
		if (!name.trim() || taken) return;
		setBusy(true);
		try {
			const { createChatChannel } = await graphql(CREATE_CHAT_CHANNEL, {
				slug,
				name,
				topic: topic.trim() || undefined,
				private: isPrivate,
				memberIds: isPrivate ? picked : [],
				projectId: linkKind === "project" && link ? link : undefined,
				taskId: linkKind === "task" && link ? link : undefined,
			});
			onCreated(createChatChannel);
		} catch (e) {
			toast.error("Couldn't start it", { desc: (e as Error).message });
			setBusy(false);
		}
	};

	const input =
		"h-11 rounded-lg border border-border bg-field px-3 font-normal text-[14px] text-foreground";
	return (
		<Modal transparent visible animationType="none" onRequestClose={onClose}>
			<Sheet
				title="New channel"
				busy={busy}
				onClose={onClose}
				footer={
					<>
						<Button
							size="lg"
							onPress={() => void submit()}
							isDisabled={busy || !name.trim() || taken}
						>
							{busy ? (
								<Spinner color={onAccent} />
							) : (
								<Button.Label>Create channel</Button.Label>
							)}
						</Button>
						<Button
							size="lg"
							variant="outline"
							onPress={onClose}
							isDisabled={busy}
						>
							<Button.Label>Cancel</Button.Label>
						</Button>
					</>
				}
			>
				<ScrollView
					keyboardShouldPersistTaps="handled"
					contentContainerClassName="gap-4 px-4 pb-4"
				>
					<View className="gap-1.5">
						<TextInput
							accessibilityLabel="Channel name"
							value={name}
							maxLength={80}
							placeholder="Name, like design-reviews"
							placeholderTextColor={q.text3}
							autoFocus
							onChangeText={setName}
							className={input}
							style={{ ...noOutline, ...(taken && { borderColor: danger }) }}
						/>
						{taken && (
							<Text
								className="font-normal text-xs text-danger"
								accessibilityLiveRegion="polite"
							>
								#general is the workspace's channel for everyone. Pick another
								name.
							</Text>
						)}
					</View>
					<TextInput
						accessibilityLabel="Topic"
						value={topic}
						maxLength={250}
						placeholder="What it's for (optional)"
						placeholderTextColor={q.text3}
						onChangeText={setTopic}
						className={input}
						style={noOutline}
					/>
					<View className="gap-1.5">
						<Text className="font-medium text-sm text-foreground">Link to</Text>
						<Segments
							value={linkKind}
							onChange={(k) => {
								setLinkKind(k);
								setLink("");
							}}
							items={[
								{ key: "none", label: "Nothing" },
								{ key: "project", label: "A project" },
								{ key: "task", label: "A task" },
							]}
						/>
					</View>
					{linkKind !== "none" && (
						<Select
							label={linkKind === "task" ? "Task" : "Project"}
							value={link}
							options={[
								[
									"",
									linkKind === "task" ? "Pick a task" : "Pick a project",
								] as const,
								...choices.map((c) => [c.id, c.label] as const),
							]}
							onChange={(id) => {
								setLink(id);
								// a channel about it is named after it, unless you named it already
								const c = choices.find((x) => x.id === id);
								if (c && !name.trim()) setName(c.name);
							}}
						/>
					)}
					<ControlField isSelected={isPrivate} onSelectedChange={setPrivate}>
						<ControlField.Indicator>
							<Checkbox />
						</ControlField.Indicator>
						<Label className="flex-1 text-[14px]">
							Private: only the people you add can see it
						</Label>
					</ControlField>
					{isPrivate && (
						<View className="gap-1">
							{people.map((p) => (
								<ControlField
									key={p.id}
									isSelected={picked.includes(p.id)}
									onSelectedChange={(on) =>
										setPicked((x) =>
											on ? [...x, p.id] : x.filter((y) => y !== p.id),
										)
									}
									className="min-h-10"
								>
									<ControlField.Indicator>
										<Checkbox />
									</ControlField.Indicator>
									<View className="min-w-0 flex-1 flex-row items-center gap-2">
										<Av name={p.name} image={p.image} size={22} />
										<Text
											numberOfLines={1}
											className="flex-1 font-normal text-[14px] text-foreground"
										>
											{p.name}
										</Text>
									</View>
								</ControlField>
							))}
							{!people.length && (
								<Text
									className="font-normal text-sm"
									style={{ color: q.text3 }}
								>
									Invite teammates to chat with them.
								</Text>
							)}
						</View>
					)}
				</ScrollView>
			</Sheet>
		</Modal>
	);
}
