import { router, useLocalSearchParams } from "expo-router";
import { useThemeColor } from "heroui-native";
import { useEffect, useMemo, useState } from "react";
import {
	ActivityIndicator,
	FlatList,
	KeyboardAvoidingView,
	Platform,
	Pressable,
	StyleSheet,
	Text,
	View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
	type ChatMessage,
	MARK_CHAT_READ,
} from "@zadaci/shared/graphql/chat-operations";
import { toast } from "@zadaci/shared/lib/toast";
import { chatData, messageData, PAGE, react } from "@/chat/data";
import { EmojiPicker } from "@/chat/emoji";
import { useChatRoom } from "@/chat/live";
import {
	ChannelIcon,
	Composer,
	DayLine,
	groupedWith,
	MessageMenu,
	MessageRow,
	newDay,
	titleOf,
} from "@/chat/parts";
import { Icon } from "@/icons";
import { graphql } from "@/lib/api";
import { useOwner, useReload, useRows } from "@/lib/use-data";
import { useWorkspace } from "@/lib/workspaces";
import { useTasksData } from "@/workspace/data";
import { SkeletonRows } from "@/workspace/parts";
import { useQ } from "@/workspace/task-bits";

// A conversation (or, with ?thread=, one message's replies), as the website's (components/chat/
// chat-view.tsx, chat-thread.tsx): newest at the bottom, earlier ones load as you scroll up,
// what you send shows at once, and new messages and "typing…" arrive live.

const newId = () =>
	`c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

export default function Conversation() {
	const { id, thread } = useLocalSearchParams<{
		id: string;
		thread?: string;
	}>();
	const slug = useWorkspace();
	const owner = useOwner();
	const q = useQ();
	const insets = useSafeAreaInsets();
	const accent = useThemeColor("accent");

	const chats = owner && slug ? chatData(owner, slug) : null;
	const channel = useRows(chats?.channels).rows?.find((c) => c.id === id);
	const c = owner && slug ? messageData(owner, slug, id, thread) : null;
	const main = owner && slug && thread ? messageData(owner, slug, id) : null;
	const { rows } = useRows(c?.messages);
	const parent = useRows(main?.messages).rows?.find((m) => m.id === thread);
	const r = useReload(c);
	const members = useTasksData(slug).data?.workspace?.members;
	const people = useMemo(() => members ?? [], [members]);
	const me = people.find((p) => p.isMe);
	const names = useMemo(
		() => new Map(people.map((p) => [p.id, p.name])),
		[people],
	);

	const [menu, setMenu] = useState<ChatMessage | null>(null);
	const [editing, setEditing] = useState<ChatMessage | null>(null);
	const [loadingOlder, setLoadingOlder] = useState(false);
	const [emojiTo, setEmojiTo] = useState<((e: string) => void) | null>(null);
	// only new sends look pending; a reaction or edit also makes a row local for a moment
	const [sending, setSending] = useState<ReadonlySet<string>>(new Set());
	const live = useChatRoom(id, me, () => {
		void r.reload();
		if (main) void main.reload();
	});

	// oldest first, as they're read
	const messages = useMemo(
		() =>
			[...(rows ?? [])].sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
		[rows],
	);
	const title = channel ? titleOf(channel, me?.id) : "";

	// opening it, and each new message while it's open, marks it read
	const count = rows?.length;
	useEffect(() => {
		if (!slug || count === undefined || thread) return;
		graphql(MARK_CHAT_READ, { slug, channelId: id })
			.then(() => chats?.reload())
			.catch(() => {});
	}, [count, slug, id, thread, chats]);

	const send = (body: string, mentionIds: string[]) => {
		if (!c || !me) return;
		if (editing) {
			const m = editing;
			setEditing(null);
			if (body === m.body) return;
			const tx = c.messages.update(m.id, (d) => {
				d.body = body;
				d.mentions = mentionIds;
				d.editedAt = new Date().toISOString();
			});
			tx.when("settled").catch((e?: Error) =>
				toast.error("Couldn't save your edit", { desc: e?.message }),
			);
			return;
		}
		const mid = newId();
		setSending((s) => new Set(s).add(mid));
		const tx = c.messages.insert({
			id: mid,
			channelId: id,
			author: { id: me.id, name: me.name, image: me.image },
			body,
			reactions: [],
			editedAt: null,
			mine: true,
			createdAt: new Date().toISOString(),
			parentId: thread ?? null,
			replyCount: 0,
			lastReplyAt: null,
			pinned: false,
			attachments: [],
			shares: [],
			mentions: mentionIds,
			mentionsMe: false,
		});
		// it's taken back out; offer it again rather than lose what was written
		tx.when("settled").catch((e?: Error) =>
			toast.error("Couldn't send your message", {
				desc: e?.message,
				action: { label: "Try again", onClick: () => send(body, mentionIds) },
			}),
		);
	};

	const loadOlder = async () => {
		if (!c || loadingOlder || c.noMore || messages.length < PAGE) return;
		setLoadingOlder(true);
		await c.loadEarlier().catch(() => {});
		setLoadingOlder(false);
	};

	// the list runs bottom-up: newest first in its data
	const data = [...messages].reverse();
	const placeholder = thread
		? "Reply…"
		: channel?.kind === "dm"
			? `Message ${title}`
			: `Message #${title}`;

	return (
		<KeyboardAvoidingView
			className="flex-1 bg-background"
			behavior={Platform.OS === "ios" ? "padding" : undefined}
		>
			<View
				className="flex-row items-center gap-2 border-b border-border px-2 pb-2"
				style={{ paddingTop: insets.top + 6 }}
			>
				<Pressable
					accessibilityRole="button"
					accessibilityLabel="Back"
					onPress={() => router.back()}
					className="size-9 items-center justify-center rounded-lg"
				>
					<Icon name="solar:arrow-left-linear" size={19} color={q.text2} />
				</Pressable>
				{channel && !thread && <ChannelIcon c={channel} meId={me?.id} />}
				<View className="min-w-0 flex-1">
					<Text
						numberOfLines={1}
						className="font-semibold text-base text-foreground"
					>
						{thread ? "Thread" : title}
					</Text>
					{(thread || channel?.topic) && (
						<Text
							numberOfLines={1}
							className="font-normal text-xs"
							style={{ color: q.text3 }}
						>
							{thread
								? channel?.kind === "dm"
									? title
									: `#${title}`
								: channel?.topic}
						</Text>
					)}
				</View>
			</View>

			{!rows ? (
				<View className="flex-1 justify-end px-4 pb-4">
					<SkeletonRows rows={6} avatar />
				</View>
			) : (
				<FlatList
					inverted
					data={data}
					keyExtractor={(m) => m.id}
					onEndReached={() => void loadOlder()}
					onEndReachedThreshold={0.3}
					keyboardShouldPersistTaps="handled"
					contentContainerStyle={{ paddingBottom: 8 }}
					refreshing={false}
					renderItem={({ item: m, index }) => {
						const prev = data[index + 1];
						const day = newDay(m, prev);
						return (
							<View>
								{day && <DayLine iso={m.createdAt} />}
								<MessageRow
									m={m}
									grouped={!day && groupedWith(m, prev)}
									slug={slug ?? ""}
									names={names}
									pending={m.$origin === "local" && sending.has(m.id)}
									onReact={(e) => c && me && react(c, m, e, me.name)}
									onMenu={() => setMenu(m)}
									onThread={
										thread
											? undefined
											: () =>
													router.push({
														pathname: "/chat/[id]",
														params: { id, thread: m.id },
													})
									}
								/>
							</View>
						);
					}}
					ListFooterComponent={
						<View>
							{loadingOlder && (
								<ActivityIndicator color={accent} className="py-3" />
							)}
							{thread && parent && (
								<View className="border-b border-border pb-3">
									<MessageRow
										m={parent}
										grouped={false}
										slug={slug ?? ""}
										names={names}
										onReact={(e) =>
											main && me && react(main, parent, e, me.name)
										}
										onMenu={() => {}}
									/>
								</View>
							)}
							{!thread &&
								messages.length > 0 &&
								messages.length < PAGE &&
								channel && (
									<View className="gap-1 px-4 pt-6 pb-2">
										<Text className="font-semibold text-lg text-foreground">
											{channel.kind === "dm" ? title : `#${title}`}
										</Text>
										<Text
											className="font-normal text-sm"
											style={{ color: q.text2 }}
										>
											This is the start of the conversation.
										</Text>
									</View>
								)}
						</View>
					}
					ListEmptyComponent={
						<View
							className="items-center gap-1 px-8 py-16"
							style={{ transform: [{ scaleY: -1 }] }}
						>
							<Text className="font-semibold text-base text-foreground">
								{thread ? "No replies yet" : "No messages yet"}
							</Text>
							<Text
								className="text-center font-normal text-sm"
								style={{ color: q.text2 }}
							>
								{thread
									? "Reply to start the thread."
									: "Say hello to get it started."}
							</Text>
						</View>
					}
				/>
			)}

			<Text
				accessibilityLiveRegion="polite"
				className="h-5 px-4 font-normal text-xs"
				style={{ color: q.text3 }}
			>
				{live.typers.length
					? `${live.typers.join(", ")} ${live.typers.length > 1 ? "are" : "is"} typing…`
					: ""}
			</Text>
			<View style={{ paddingBottom: Math.max(insets.bottom, 8) }}>
				<Composer
					members={people}
					placeholder={placeholder}
					editing={editing}
					onSend={send}
					onCancelEdit={() => setEditing(null)}
					onTyping={live.imTyping}
					onEmoji={(insert) => setEmojiTo(() => insert)}
				/>
			</View>

			{emojiTo && (
				<View style={StyleSheet.absoluteFill}>
					<EmojiPicker
						onClose={() => setEmojiTo(null)}
						onPick={(e) => {
							emojiTo(e);
							setEmojiTo(null);
						}}
					/>
				</View>
			)}
			{menu && c && (
				<View style={StyleSheet.absoluteFill}>
					<MessageMenu
						m={menu}
						inThread={!!thread}
						onClose={() => setMenu(null)}
						onReact={(e) => me && react(c, menu, e, me.name)}
						onThread={() =>
							router.push({
								pathname: "/chat/[id]",
								params: { id, thread: menu.id },
							})
						}
						onEdit={() => setEditing(menu)}
						onPin={() => {
							const tx = c.messages.update(menu.id, (d) => {
								d.pinned = !d.pinned;
							});
							tx.when("settled").catch((e?: Error) =>
								toast.error("Couldn't pin the message", { desc: e?.message }),
							);
						}}
						onDelete={() => {
							const tx = c.messages.delete(menu.id);
							setMenu(null);
							tx.when("settled").catch((e?: Error) =>
								toast.error("Couldn't delete the message", {
									desc: e?.message,
								}),
							);
						}}
					/>
				</View>
			)}
		</KeyboardAvoidingView>
	);
}
