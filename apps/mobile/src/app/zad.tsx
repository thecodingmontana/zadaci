import * as Clipboard from "expo-clipboard";
import { router } from "expo-router";
import { Button, useThemeColor } from "heroui-native";
import { type ComponentRef, useRef, useState } from "react";
import {
	Alert,
	KeyboardAvoidingView,
	Pressable,
	ScrollView,
	Text,
	TextInput,
	View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
	AI_STATUS,
	DELETE_AI_CONVERSATION,
	SHELL,
} from "@zadaci/shared/graphql/operations";
import { MAX_MESSAGE } from "@zadaci/shared/lib/ai/approval-tools";
import { assistantThread } from "@zadaci/shared/lib/ai/prompt";
import {
	type Item,
	itemsOf,
	READ_ONLY,
	SUGGESTIONS,
	withMentions,
} from "@zadaci/shared/lib/ai/zad";
import { PRIORITIES, taskStatus } from "@zadaci/shared/lib/tasks";
import { toast } from "@zadaci/shared/lib/toast";
import { Icon } from "@/icons";
import { graphql } from "@/lib/api";
import { authClient } from "@/lib/auth";
import { reloadActiveQueries, useQuery } from "@/lib/query";
import { useWorkspace } from "@/lib/workspaces";
import { noOutline, useQ } from "@/workspace/task-bits";
import {
	ItemList,
	MentionPicker,
	MessageText,
	openItem,
	ThinkingCard,
} from "@/zad/parts";
import { useZad } from "@/zad/use-zad";
import { useTasksData } from "@/workspace/data";
import { SkeletonRows } from "@/workspace/parts";

// Zad, as the website's side panel (components/ai/assistant-panel.tsx and assistant-chat.tsx),
// full screen on a phone: one chat per person per workspace, kept until it's cleared.

export default function Zad() {
	const slug = useWorkspace();
	const user = authClient.useSession().data?.user;
	const ws = useQuery(SHELL, slug ? { slug } : null).data?.workspace;
	const insets = useSafeAreaInsets();
	const q = useQ();
	// a new key after clearing gives the chat a fresh, empty start
	const [round, setRound] = useState(0);
	const threadId = ws && user ? assistantThread(ws.id, user.id) : null;

	function clear() {
		if (!slug || !threadId) return;
		Alert.alert(
			"Clear the chat history?",
			"Every message in this chat is deleted. Changes Zad made to your work stay.",
			[
				{ text: "Cancel", style: "cancel" },
				{
					text: "Clear history",
					style: "destructive",
					onPress: () =>
						void toast
							.promise(
								graphql(DELETE_AI_CONVERSATION, { slug, id: threadId }),
								{
									loading: "Clearing…",
									success: "Chat history cleared",
									error: "Couldn't clear the history",
								},
							)
							.then(() => setRound((r) => r + 1))
							.catch(() => {}),
				},
			],
		);
	}

	const icon = (
		name: Parameters<typeof Icon>[0]["name"],
		label: string,
		onPress: () => void,
	) => (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={label}
			onPress={onPress}
			className="size-9 items-center justify-center rounded-lg"
		>
			<Icon name={name} size={19} color={q.text2} />
		</Pressable>
	);

	return (
		<KeyboardAvoidingView
			className="flex-1 bg-background"
			behavior="padding"
			style={{ paddingTop: insets.top }}
		>
			<View className="flex-row items-center gap-1 border-b border-border px-3 pb-1.5 pt-1.5">
				{icon("solar:arrow-left-linear", "Back", () => router.back())}
				<Icon name="hugeicons:ai-magic" size={17} color={q.text2} />
				<Text className="ml-1 flex-1 font-semibold text-base text-foreground">
					Zad
				</Text>
				{icon("solar:eraser-linear", "Clear history", clear)}
			</View>
			{slug && threadId ? (
				<Chat key={`${threadId}-${round}`} slug={slug} threadId={threadId} />
			) : (
				<View className="flex-1 justify-end px-4 pb-4">
					<SkeletonRows rows={4} avatar />
				</View>
			)}
			<View style={{ height: insets.bottom }} />
		</KeyboardAvoidingView>
	);
}

function Chat({ slug, threadId }: { slug: string; threadId: string }) {
	const q = useQ();
	const fg = useThemeColor("foreground");
	const danger = useThemeColor("danger");
	const ai = useQuery(AI_STATUS, {});
	const status = ai.data?.aiStatus;
	const own = status?.keys.find((k) => k.active);
	const free = status && !own ? Math.max(0, status.limit - status.used) : null;
	const chat = useZad({
		slug,
		threadId,
		// an answer may have changed anything: refresh what's on screen (and the free allowance)
		onFinish: () => void reloadActiveQueries(),
		onError: () => void ai.reload(),
	});
	const { messages, isLoading, error, interrupts, resuming } = chat;
	const list = useRef<ComponentRef<typeof ScrollView>>(null);
	const [text, setText] = useState("");
	const [caret, setCaret] = useState(0);
	// what's typed after "@" (null when no mention is being written)
	const [mention, setMention] = useState<string | null>(null);
	const [picked, setPicked] = useState<Item[]>([]);
	// how long each answer worked, for "Worked for 7s" (answers loaded from history show none)
	const timing = useRef(new Map<string, { start: number; seconds?: number }>());

	// the agent's tool rounds come back as several assistant messages: one turn shows them as one
	const turns: (typeof messages)[number][] = [];
	for (const m of messages) {
		const prev = turns.at(-1);
		if (m.role === "assistant" && prev?.role === "assistant")
			turns[turns.length - 1] = {
				...prev,
				parts: [...prev.parts, ...m.parts],
			};
		else turns.push(m);
	}
	const answer = turns.at(-1);
	if (answer?.role === "assistant") {
		const t = timing.current.get(answer.id);
		if (isLoading && !t) timing.current.set(answer.id, { start: Date.now() });
		else if (!isLoading && t && t.seconds === undefined)
			t.seconds = Math.max(1, Math.round((Date.now() - t.start) / 1000));
	}

	// each change Zad makes shows everywhere as it lands, not only when the whole answer is done
	const changes = messages.reduce(
		(n, m) =>
			n +
			m.parts.filter(
				(p) =>
					p.type === "tool-call" &&
					p.output !== undefined &&
					!READ_ONLY.has(String(p.name)),
			).length,
		0,
	);
	const seen = useRef(changes);
	if (changes > seen.current) {
		seen.current = changes;
		void reloadActiveQueries();
	}

	const open = (item: Item) => openItem(slug, item);
	const typed = (value: string, at: number) => {
		setText(value);
		setCaret(at);
		const m = /(?:^|\s)@([^\s@]{0,40})$/.exec(value.slice(0, at));
		setMention(m ? m[1] : null);
	};
	const shown = picked.filter((i) => text.includes(`@${i.label}`));
	const pick = (item: Item) => {
		const before = text.slice(0, caret).replace(/@[^\s@]{0,40}$/, "");
		const name = `@${item.label}`;
		const next = `${before}${name} ${text.slice(caret)}`;
		setText(next);
		setCaret(before.length + name.length + 1);
		setPicked((list) => [...list.filter((i) => i.id !== item.id), item]);
		setMention(null);
	};
	const unpick = (item: Item) => {
		setText((t) =>
			t.replace(`@${item.label} `, "").replace(`@${item.label}`, ""),
		);
		setPicked((list) => list.filter((i) => i.id !== item.id));
	};
	const send = (value: string) => {
		const body = withMentions(value, shown);
		if (!body || isLoading || body.length > MAX_MESSAGE) return;
		setText("");
		setPicked([]);
		setMention(null);
		void chat.send(body);
	};
	const keyProblem =
		!!error && /free messages|daily limit|API key/i.test(error.message);

	return (
		<>
			<ScrollView
				ref={list}
				className="flex-1"
				contentContainerClassName="grow gap-3 px-4 pt-3 pb-4"
				keyboardShouldPersistTaps="handled"
				keyboardDismissMode="interactive"
				onContentSizeChange={() =>
					list.current?.scrollToEnd({ animated: true })
				}
				accessibilityLiveRegion="polite"
			>
				{!messages.length && (
					<View className="my-auto items-center gap-1 py-6">
						<Text className="font-semibold text-[22px] text-foreground">
							Hi, I'm Zad
						</Text>
						<Text
							className="text-center font-normal text-sm"
							style={{ color: q.text3 }}
						>
							Ask about your tasks, projects, notes and bookmarks, or tell me
							what to change.
						</Text>
						<View className="mt-3.5 flex-row flex-wrap justify-center gap-1.5">
							{SUGGESTIONS.map((s) => (
								<Button
									key={s}
									size="sm"
									variant="outline"
									onPress={() => send(s)}
								>
									<Button.Label>{s}</Button.Label>
								</Button>
							))}
						</View>
					</View>
				)}
				{turns.map((m, idx) => {
					const last = idx === turns.length - 1;
					const said = m.parts
						.map((p) => (p.type === "text" ? p.content : ""))
						.join("")
						.trim();
					if (m.role === "user")
						return (
							<View
								key={m.id}
								className="max-w-[90%] self-end px-3.5 py-2.5"
								style={{
									backgroundColor: q.surface2,
									borderRadius: 14,
									borderBottomRightRadius: 4,
								}}
							>
								<MessageText text={said} onOpen={open} />
							</View>
						);
					const calls = m.parts.flatMap((p) =>
						p.type === "tool-call"
							? [
									{
										name: String(p.name),
										input: p.input ?? p.arguments,
										output: p.output,
									},
								]
							: [],
					);
					const live = isLoading && last;
					const time = timing.current.get(m.id);
					return (
						<View key={m.id} className="gap-1.5">
							{calls.length > 0 && (
								<ThinkingCard
									calls={calls}
									live={live}
									startedAt={time?.start}
									seconds={time?.seconds}
									onOpen={open}
								/>
							)}
							{!!said && <MessageText text={said} onOpen={open} />}
							{!live && (
								<ItemList
									items={calls
										.filter((c) => c.name !== "searchItems")
										.flatMap(itemsOf)}
									onOpen={open}
								/>
							)}
							{!live && !!said && (
								<View className="flex-row gap-0.5">
									<Pressable
										accessibilityRole="button"
										accessibilityLabel="Copy"
										onPress={() =>
											void Clipboard.setStringAsync(said).then(() =>
												toast.success("Answer copied"),
											)
										}
										className="size-8 items-center justify-center rounded-md"
									>
										<Icon name="solar:copy-linear" size={15} color={q.text3} />
									</Pressable>
									{last && (
										<Pressable
											accessibilityRole="button"
											accessibilityLabel="Answer again"
											onPress={() => void chat.reload()}
											className="size-8 items-center justify-center rounded-md"
										>
											<Icon
												name="solar:restart-linear"
												size={15}
												color={q.text3}
											/>
										</Pressable>
									)}
								</View>
							)}
						</View>
					);
				})}
				{interrupts.map((it) =>
					it.kind === "tool-approval" ? (
						<Approval
							key={it.id}
							slug={slug}
							tool={it.toolName}
							args={it.originalArgs as ApprovalArgs}
							busy={!it.canResolve || resuming}
							onAnswer={(ok) => it.resolveInterrupt(ok)}
						/>
					) : null,
				)}
				{isLoading && turns.at(-1)?.role === "user" && (
					<Text className="font-normal text-sm" style={{ color: q.text3 }}>
						Thinking…
					</Text>
				)}
				{error && (
					<View
						accessibilityRole="alert"
						className="gap-2 rounded-xl border p-3"
						style={{ borderColor: `${danger}55` }}
					>
						<Text className="font-normal text-sm text-danger">
							{error.message || "Zad couldn't answer. Try again."}
						</Text>
						<View className="flex-row">
							<Button
								size="sm"
								variant="outline"
								onPress={() =>
									keyProblem
										? router.push({
												pathname: "/settings/[sec]",
												params: { sec: "ai" },
											})
										: void chat.reload()
								}
							>
								<Button.Label>
									{keyProblem ? "Connect a key" : "Try again"}
								</Button.Label>
							</Button>
						</View>
					</View>
				)}
			</ScrollView>

			<View className="gap-2 border-t border-border px-3 pt-2 pb-2">
				{mention !== null && (
					<MentionPicker slug={slug} q={mention} onPick={pick} />
				)}
				{shown.length > 0 && (
					<View className="flex-row flex-wrap gap-1.5">
						{shown.map((item) => (
							<View
								key={`${item.kind}-${item.id}`}
								className="max-w-[220px] flex-row items-center gap-1 rounded-md border border-border bg-surface py-0.5 pr-1 pl-2"
							>
								<Text
									numberOfLines={1}
									className="shrink font-normal text-xs text-foreground"
								>
									{item.label}
								</Text>
								<Pressable
									accessibilityRole="button"
									accessibilityLabel={`Remove ${item.label}`}
									onPress={() => unpick(item)}
									hitSlop={6}
								>
									<Icon name="hugeicons:cancel-01" size={12} color={q.text3} />
								</Pressable>
							</View>
						))}
					</View>
				)}
				<View className="rounded-xl border border-border bg-field px-3 pt-2 pb-1.5">
					<TextInput
						accessibilityLabel="Message Zad"
						value={text}
						onChangeText={(v) => typed(v, v.length)}
						onSelectionChange={(e) => {
							const at = e.nativeEvent.selection.end;
							setCaret(at);
							const m = /(?:^|\s)@([^\s@]{0,40})$/.exec(text.slice(0, at));
							setMention(m ? m[1] : null);
						}}
						placeholder="Ask Zad, or type @ to mention a project, task or note…"
						placeholderTextColor={q.text3}
						multiline
						maxLength={MAX_MESSAGE}
						className="max-h-32 min-h-10 font-normal text-[15px]"
						style={{ ...noOutline, color: fg }}
					/>
					<View className="flex-row items-center">
						<Pressable
							accessibilityRole="button"
							accessibilityLabel="Mention a project, task or note"
							onPress={() => {
								const lead =
									caret && !/\s$/.test(text.slice(0, caret)) ? " " : "";
								typed(
									`${text.slice(0, caret)}${lead}@${text.slice(caret)}`,
									caret + lead.length + 1,
								);
							}}
							className="size-8 items-center justify-center rounded-md"
						>
							<Icon
								name="solar:mention-circle-linear"
								size={18}
								color={q.text2}
							/>
						</Pressable>
						<View className="flex-1" />
						{isLoading ? (
							<Button size="sm" variant="outline" onPress={chat.stop}>
								<Button.Label>Stop</Button.Label>
							</Button>
						) : (
							<Button
								size="sm"
								onPress={() => send(text)}
								isDisabled={!text.trim()}
							>
								<Button.Label>Send</Button.Label>
							</Button>
						)}
					</View>
				</View>
				{!own && free !== null && (
					<Text
						className="text-center font-normal text-xs"
						style={{ color: q.text3 }}
					>
						{free} of {status?.limit} free messages left today.{" "}
						<Text
							accessibilityRole="link"
							onPress={() =>
								router.push({
									pathname: "/settings/[sec]",
									params: { sec: "ai" },
								})
							}
							className="font-medium"
							style={{ color: q.text2 }}
						>
							Add your own key
						</Text>{" "}
						for more.
					</Text>
				)}
			</View>
		</>
	);
}

type ApprovalArgs = {
	taskIds?: string[];
	projectId?: string;
	status?: string;
	priority?: string;
	dueDate?: string | null;
	addTags?: string[];
};

/** "Approve this?" for deletes and bulk changes: which tasks, and exactly what changes. */
function Approval({
	slug,
	tool,
	args,
	busy,
	onAnswer,
}: {
	slug: string;
	tool: string;
	args: ApprovalArgs;
	busy: boolean;
	onAnswer: (approved: boolean) => void;
}) {
	const q = useQ();
	const amber = q.amber;
	const tasks = useTasksData(tool === "archiveProject" ? null : slug).data
		?.workspace?.tasks;
	const project = useQuery(SHELL, { slug }).data?.workspace?.projects.find(
		(p) => p.id === args.projectId,
	);
	const names = new Map((tasks ?? []).map((t) => [t.id, `${t.key} ${t.name}`]));
	const ids = args.taskIds ?? [];
	const lines =
		tool === "archiveProject"
			? ["It leaves the sidebar; you can bring it back from Archive."]
			: tool === "deleteTasks"
				? ["Delete these tasks (you can restore them later)"]
				: [
						args.status && `Status → ${taskStatus(args.status).name}`,
						args.priority &&
							`Priority → ${PRIORITIES.find((p) => p.id === args.priority)?.name ?? args.priority}`,
						args.dueDate !== undefined &&
							`Due date → ${args.dueDate ?? "none"}`,
						args.addTags?.length && `Add tags: ${args.addTags.join(", ")}`,
					].filter((l): l is string => !!l);
	return (
		<View
			accessibilityLabel="Approve Zad's change"
			className="gap-2 rounded-xl border p-3"
			style={{ borderColor: `${amber}66` }}
		>
			<View className="flex-row items-center gap-2">
				<Icon name="solar:shield-warning-linear" size={16} color={amber} />
				<Text className="flex-1 font-semibold text-sm text-foreground">
					{tool === "archiveProject"
						? `Archive “${project?.title ?? "this project"}”?`
						: `${tool === "deleteTasks" ? "Delete" : "Change"} ${ids.length} ${ids.length === 1 ? "task" : "tasks"}?`}
				</Text>
			</View>
			{lines.map((l) => (
				<Text
					key={l}
					className="font-normal text-sm"
					style={{ color: q.text2 }}
				>
					• {l}
				</Text>
			))}
			{ids.length > 0 && (
				<View className="gap-0.5">
					{ids.slice(0, 12).map((id) => (
						<Text
							key={id}
							numberOfLines={1}
							className="font-normal text-sm text-foreground"
						>
							{names.get(id) ?? id}
						</Text>
					))}
					{ids.length > 12 && (
						<Text className="font-normal text-sm" style={{ color: q.text3 }}>
							and {ids.length - 12} more
						</Text>
					)}
				</View>
			)}
			<View className="flex-row gap-1.5">
				<Button size="sm" isDisabled={busy} onPress={() => onAnswer(true)}>
					<Button.Label>Approve</Button.Label>
				</Button>
				<Button
					size="sm"
					variant="outline"
					isDisabled={busy}
					onPress={() => onAnswer(false)}
				>
					<Button.Label>Cancel</Button.Label>
				</Button>
			</View>
		</View>
	);
}
