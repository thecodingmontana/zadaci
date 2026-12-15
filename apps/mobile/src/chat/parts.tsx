import * as Clipboard from "expo-clipboard";
import * as DocumentPicker from "expo-document-picker";
import { router } from "expo-router";
import { useThemeColor } from "heroui-native";
import { Fragment, useState } from "react";
import {
	Image,
	Linking,
	Pressable,
	ScrollView,
	Text,
	TextInput,
	View,
} from "react-native";
import type {
	ChatChannel,
	ChatMessage,
	ChatShare,
} from "@zadaci/shared/graphql/chat-operations";
import type { SettingsMember } from "@zadaci/shared/graphql/operations";
import { toast } from "@zadaci/shared/lib/toast";
import { escapeRe, maxUpload } from "@zadaci/shared/lib/files";
import { ImageViewer } from "@/image-viewer";
import { EmojiPicker } from "@/chat/emoji";
import { clock, RecordingBar, useVoiceNote, VoicePlayer } from "@/chat/voice";
import { ShareCard } from "@/chat/share-card";
import { Icon, type IconName } from "@/icons";
import { ConfirmModal } from "@/settings/confirm";
import { openTask } from "@/tasks/context";
import { Sheet } from "@/workspace/sheet";
import { Av, noOutline, useQ } from "@/workspace/task-bits";

// The website's chat pieces (components/chat/chat-nav.tsx, chat-message.tsx), for a phone.

export const EMOJI = ["👍", "❤️", "🎉", "👀", "🚀", "😄", "🙏", "✅"];

const dayOf = (iso: string) => new Date(iso).toDateString();
/** "Today", "Yesterday", or the date. */
export function dayLabel(iso: string) {
	const d = new Date(iso);
	const today = new Date();
	const y = new Date();
	y.setDate(today.getDate() - 1);
	if (d.toDateString() === today.toDateString()) return "Today";
	if (d.toDateString() === y.toDateString()) return "Yesterday";
	return d.toLocaleDateString("en-US", {
		weekday: "long",
		month: "long",
		day: "numeric",
		...(d.getFullYear() !== today.getFullYear() && { year: "numeric" }),
	});
}
export const newDay = (m: ChatMessage, prev: ChatMessage | undefined) =>
	!prev || dayOf(prev.createdAt) !== dayOf(m.createdAt);

const time = (iso: string) =>
	new Date(iso).toLocaleTimeString("en-US", {
		hour: "numeric",
		minute: "2-digit",
	});

/** A conversation's icon: a person (DM), people (group DM), a lock (private) or a hash. */
export function ChannelIcon({ c, meId }: { c: ChatChannel; meId?: string }) {
	const q = useQ();
	if (c.kind === "dm") {
		const other = c.people.find((p) => p.id !== meId) ?? c.people[0];
		if (c.people.length > 2)
			return (
				<Icon
					name="solar:users-group-two-rounded-linear"
					size={18}
					color={q.text2}
				/>
			);
		return <Av name={other?.name ?? "?"} image={other?.image} size={22} />;
	}
	const icon: IconName =
		c.link?.kind === "task"
			? "solar:checklist-minimalistic-linear"
			: c.link?.kind === "project"
				? "solar:folder-linear"
				: c.private
					? "solar:lock-keyhole-minimalistic-linear"
					: "solar:hashtag-linear";
	return <Icon name={icon} size={18} color={q.text2} />;
}

/** One conversation in the list: its icon, name and unread count. */
export function ChannelRow({
	c,
	title,
	meId,
	onPress,
	onLongPress,
}: {
	c: ChatChannel;
	title: string;
	meId?: string;
	onPress: () => void;
	onLongPress?: () => void;
}) {
	const q = useQ();
	const accent = useThemeColor("accent");
	const onAccent = useThemeColor("accent-foreground");
	const foreground = useThemeColor("foreground");
	const unread = c.unread > 0;
	return (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={unread ? `${title}, ${c.unread} unread` : title}
			onPress={onPress}
			onLongPress={onLongPress}
			className="min-h-12 flex-row items-center gap-3 px-4 py-2.5"
		>
			<View className="w-6 items-center">
				<ChannelIcon c={c} meId={meId} />
			</View>
			<Text
				numberOfLines={1}
				className={`min-w-0 flex-1 text-[15px] ${unread ? "font-semibold" : "font-normal"}`}
				style={{ color: unread ? foreground : q.text2 }}
			>
				{title}
			</Text>
			{c.favorite && <Icon name="solar:star-bold" size={13} color={q.amber} />}
			{unread && (
				<View
					className="h-5 min-w-5 items-center justify-center rounded-full px-1.5"
					style={{ backgroundColor: accent }}
				>
					<Text
						className="font-semibold text-[11px]"
						style={{ color: onAccent }}
					>
						{c.unread > 99 ? "99+" : c.unread}
					</Text>
				</View>
			)}
		</Pressable>
	);
}

/** Message text with the people picked from the @ list marked, each opening their page. */
export function Body({
	m,
	names,
}: {
	m: ChatMessage;
	names: Map<string, string>;
}) {
	const accent = useThemeColor("accent");
	// each picked person by name (the first pick wins if two share a name)
	const byName = new Map<string, string>();
	for (const id of m.mentions) {
		const name = names.get(id);
		if (name && !byName.has(name)) byName.set(name, id);
	}
	const picked = [...byName.keys()];
	if (!picked.length) return <>{m.body}</>;
	// longest first, so "Sam Lee" wins over "Sam"
	const escaped = picked.sort((a, b) => b.length - a.length).map(escapeRe);
	const parts = m.body.split(new RegExp(`(@(?:${escaped.join("|")}))`));
	// where each part starts in the text: a steady key
	const starts: number[] = [];
	let at = 0;
	for (const part of parts) {
		starts.push(at);
		at += part.length;
	}
	return (
		<>
			{parts.map((part, i) => {
				const key = starts[i] ?? i;
				const who = byName.get(part.slice(1));
				return i % 2 ? (
					// a mention stands out from the text and opens that person's page
					<Text
						key={key}
						accessibilityRole="link"
						onPress={
							who
								? () =>
										router.push({
											pathname: "/members/[id]",
											params: { id: who },
										})
								: undefined
						}
						className="font-semibold"
						style={{ color: accent, backgroundColor: `${accent}26` }}
					>
						{part}
					</Text>
				) : (
					<Fragment key={key}>{part}</Fragment>
				);
			})}
		</>
	);
}

function openShare(s: ChatShare) {
	if (s.kind === "task") return openTask(s.id);
	if (s.kind === "project")
		return router.push({ pathname: "/p/[id]", params: { id: s.id } });
	if (s.kind === "note")
		return router.push({ pathname: "/notes/[id]", params: { id: s.id } });
	router.push("/bookmarks");
}

const kb = (n: number) =>
	n < 1024 * 1024
		? `${Math.max(1, Math.round(n / 1024))} KB`
		: `${(n / 1024 / 1024).toFixed(1)} MB`;

/** A picture at its own shape (no cropping), up to a phone-sized box; a tap opens it full screen. */
function ChatImage({ url, name }: { url: string; name: string }) {
	const [ratio, setRatio] = useState(4 / 3);
	const [open, setOpen] = useState(false);
	// fits 260 wide and 320 tall, whichever comes first
	const width = Math.min(260, 320 * ratio);
	return (
		<>
			<Pressable
				accessibilityRole="imagebutton"
				accessibilityLabel={`${name}, open full screen`}
				onPress={() => setOpen(true)}
				className="self-start"
			>
				<Image
					source={{ uri: url }}
					onLoad={(e) => {
						const { width: w, height: h } = e.nativeEvent.source ?? {};
						if (w && h) setRatio(w / h);
					}}
					style={{ width, aspectRatio: ratio }}
					className="rounded-xl border border-border"
					resizeMode="contain"
				/>
			</Pressable>
			<ImageViewer
				url={open ? url : null}
				name={name}
				onClose={() => setOpen(false)}
			/>
		</>
	);
}

/** A message: who and when (unless it follows theirs), its text, files, shares and reactions. */
export function MessageRow({
	m,
	grouped,
	names,
	pending,
	onReact,
	onMenu,
	onThread,
}: {
	m: ChatMessage;
	grouped: boolean;
	names: Map<string, string>;
	/** still on its way to the server */
	pending?: boolean;
	onReact: (emoji: string) => void;
	onMenu: () => void;
	/** open its thread (not inside a thread) */
	onThread?: () => void;
}) {
	const q = useQ();
	const accent = useThemeColor("accent");
	return (
		<Pressable
			onLongPress={onMenu}
			delayLongPress={300}
			accessibilityHint="Long press for reactions, reply, edit and more"
			className={`flex-row gap-2.5 px-4 ${grouped ? "pt-0.5" : "pt-3"}`}
			style={pending ? { opacity: 0.6 } : undefined}
		>
			<View className="w-8">
				{!grouped && (
					<Av name={m.author?.name ?? "?"} image={m.author?.image} size={32} />
				)}
			</View>
			<View className="min-w-0 flex-1 gap-1 pb-0.5">
				{!grouped && (
					<View className="flex-row items-baseline gap-2">
						<Text className="font-semibold text-[15px] text-foreground">
							{m.author?.name ?? "Deleted user"}
						</Text>
						<Text className="font-normal text-xs" style={{ color: q.text3 }}>
							{pending ? "Sending…" : time(m.createdAt)}
						</Text>
						{m.pinned && (
							<Icon name="solar:pin-linear" size={12} color={q.text3} />
						)}
					</View>
				)}
				{!!m.body && (
					<Text
						selectable
						className="font-normal text-[15px] leading-[21px] text-foreground"
					>
						<Body m={m} names={names} />
						{m.editedAt && (
							<Text className="font-normal text-xs" style={{ color: q.text3 }}>
								{" "}
								(edited)
							</Text>
						)}
					</Text>
				)}
				{m.attachments.map((a) =>
					a.type.startsWith("image/") ? (
						<ChatImage key={a.url} url={a.url} name={a.name} />
					) : a.type.startsWith("audio/") ? (
						<VoicePlayer key={a.url} a={a} />
					) : (
						<Pressable
							key={a.url}
							accessibilityRole="link"
							onPress={() => void Linking.openURL(a.url)}
							className="flex-row items-center gap-2.5 self-start rounded-xl border border-border bg-surface px-3 py-2"
						>
							<Icon name="solar:file-linear" size={18} color={q.text2} />
							<View className="max-w-56">
								<Text
									numberOfLines={1}
									className="font-medium text-sm text-foreground"
								>
									{a.name}
								</Text>
								<Text
									className="font-normal text-xs"
									style={{ color: q.text3 }}
								>
									{kb(a.size)}
								</Text>
							</View>
						</Pressable>
					),
				)}
				{m.shares.map((s) => (
					<ShareCard
						key={`${s.kind}:${s.id}`}
						s={s}
						open={() => openShare(s)}
					/>
				))}
				{m.reactions.length > 0 && (
					<View className="flex-row flex-wrap gap-1.5 pt-0.5">
						{m.reactions.map((r) => (
							<Pressable
								key={r.emoji}
								accessibilityRole="button"
								accessibilityLabel={`${r.emoji} ${r.count}, ${r.names.join(", ")}`}
								onPress={() => onReact(r.emoji)}
								className="h-7 flex-row items-center gap-1 rounded-full border px-2"
								style={{
									borderColor: r.mine ? accent : q.borderStrong,
									...(r.mine && { backgroundColor: `${accent}1a` }),
								}}
							>
								<Text className="text-sm text-foreground">{r.emoji}</Text>
								<Text
									className="font-normal text-xs"
									style={{ color: q.text2 }}
								>
									{r.count}
								</Text>
							</Pressable>
						))}
					</View>
				)}
				{onThread && m.replyCount > 0 && (
					<Pressable
						accessibilityRole="button"
						onPress={onThread}
						className="flex-row items-center gap-1.5 self-start py-1"
					>
						<Icon
							name="solar:chat-round-line-linear"
							size={14}
							color={accent}
						/>
						<Text className="font-medium text-[13px]" style={{ color: accent }}>
							{m.replyCount} {m.replyCount === 1 ? "reply" : "replies"}
						</Text>
					</Pressable>
				)}
			</View>
		</Pressable>
	);
}

/** A day's heading between messages. */
export function DayLine({ iso }: { iso: string }) {
	const q = useQ();
	return (
		<View className="flex-row items-center gap-3 px-4 pt-4 pb-1">
			<View className="h-px flex-1" style={{ backgroundColor: q.divider }} />
			<Text className="font-medium text-xs" style={{ color: q.text3 }}>
				{dayLabel(iso)}
			</Text>
			<View className="h-px flex-1" style={{ backgroundColor: q.divider }} />
		</View>
	);
}

/** A message's long-press menu: react, reply in a thread, copy, and for yours edit and delete. */
export function MessageMenu({
	m,
	inThread,
	onReact,
	onThread,
	onEdit,
	onPin,
	onDelete,
	onClose,
}: {
	m: ChatMessage;
	inThread: boolean;
	onReact: (emoji: string) => void;
	onThread: () => void;
	onEdit: () => void;
	onPin: () => void;
	onDelete: () => void;
	onClose: () => void;
}) {
	const q = useQ();
	const [deleting, setDeleting] = useState(false);
	const [picking, setPicking] = useState(false);
	const items: {
		icon: IconName;
		label: string;
		danger?: boolean;
		run: () => void;
	}[] = [
		...(inThread
			? []
			: [
					{
						icon: "solar:chat-round-line-linear" as IconName,
						label: "Reply in thread",
						run: onThread,
					},
				]),
		{
			icon: "solar:copy-linear",
			label: "Copy text",
			run: () => {
				void Clipboard.setStringAsync(m.body);
				toast.success("Copied");
			},
		},
		{
			icon: "solar:pin-linear",
			label: m.pinned ? "Unpin" : "Pin to conversation",
			run: onPin,
		},
		...(m.mine
			? [
					{ icon: "solar:pen-linear" as IconName, label: "Edit", run: onEdit },
					{
						icon: "solar:trash-bin-minimalistic-linear" as IconName,
						label: "Delete",
						danger: true,
						run: () => setDeleting(true),
					},
				]
			: []),
	];
	return (
		<>
			{picking && (
				<EmojiPicker
					onClose={onClose}
					onPick={(e) => {
						onReact(e);
						onClose();
					}}
				/>
			)}
			{!deleting && !picking && (
				<Sheet title="Message" onClose={onClose}>
					<View className="flex-row justify-between px-4 pb-2">
						{EMOJI.slice(0, 7).map((e) => (
							<Pressable
								key={e}
								accessibilityRole="button"
								accessibilityLabel={`React ${e}`}
								onPress={() => {
									onReact(e);
									onClose();
								}}
								className="size-10 items-center justify-center rounded-full bg-surface"
							>
								<Text className="text-xl text-foreground">{e}</Text>
							</Pressable>
						))}
						<Pressable
							accessibilityRole="button"
							accessibilityLabel="More reactions"
							onPress={() => setPicking(true)}
							className="size-10 items-center justify-center rounded-full bg-surface"
						>
							<Icon
								name="solar:smile-circle-linear"
								size={20}
								color={q.text2}
							/>
						</Pressable>
					</View>
					<View className="px-4 pb-2">
						{items.map((it) => (
							<Pressable
								key={it.label}
								accessibilityRole="button"
								onPress={() => {
									if (it.label !== "Delete") onClose();
									it.run();
								}}
								className="min-h-12 flex-row items-center gap-3"
							>
								<Icon
									name={it.icon}
									size={18}
									color={it.danger ? q.red : q.text2}
								/>
								<Text
									className="font-normal text-base text-foreground"
									style={it.danger ? { color: q.red } : undefined}
								>
									{it.label}
								</Text>
							</Pressable>
						))}
					</View>
				</Sheet>
			)}
			<ConfirmModal
				open={deleting}
				onOpenChange={(open) => {
					setDeleting(open);
					if (!open) onClose();
				}}
				title="Delete this message?"
				body="It's removed for everyone. This can't be undone."
				ok="Delete message"
				danger
				onConfirm={onDelete}
			/>
		</>
	);
}

/**
 * The message box: @ suggests people (picked ones are mentioned), send shows it at once. Editing
 * a message puts it here with "Save".
 */
/** A file picked for the next message. */
export type Picked = {
	uri: string;
	name: string;
	size?: number;
	mimeType?: string;
	/** the web preview's own file, which the upload needs */
	file?: Blob;
	/** a voice note's length */
	seconds?: number;
};
// as the website's chat box
const MAX_FILES = 10;

export function Composer({
	members,
	placeholder,
	editing,
	onSend,
	onCancelEdit,
	onTyping,
}: {
	members: SettingsMember[];
	placeholder: string;
	/** a message of yours being edited */
	editing?: ChatMessage | null;
	onSend: (body: string, mentionIds: string[], files: Picked[]) => void;
	onCancelEdit: () => void;
	onTyping: () => void;
}) {
	const q = useQ();
	const accent = useThemeColor("accent");
	const onAccent = useThemeColor("accent-foreground");
	const [text, setText] = useState("");
	const [caret, setCaret] = useState(0);
	const [picked, setPicked] = useState<string[]>([]);
	const [editingId, setEditingId] = useState<string | null>(null);
	const [files, setFiles] = useState<Picked[]>([]);
	const voice = useVoiceNote((note) =>
		setFiles((fs) => [...fs, note].slice(0, MAX_FILES)),
	);
	// starting an edit fills the box with that message
	if ((editing?.id ?? null) !== editingId) {
		setEditingId(editing?.id ?? null);
		setText(editing?.body ?? "");
		setCaret(editing?.body.length ?? 0);
		setPicked(editing?.mentions ?? []);
	}
	const mention = /@([\w.-]*)$/.exec(text.slice(0, caret))?.[1];
	const matches =
		mention === undefined
			? []
			: members
					.filter((m) =>
						m.name
							.toLowerCase()
							.split(/\s+/)
							.some((w) => w.startsWith(mention.toLowerCase())),
					)
					.slice(0, 5);
	const pick = (m: SettingsMember) => {
		const before = text.slice(0, caret).replace(/@[\w.-]*$/, `@${m.name} `);
		setText(before + text.slice(caret));
		setCaret(before.length);
		setPicked((p) => (p.includes(m.id) ? p : [...p, m.id]));
	};
	const attach = async () => {
		const res = await DocumentPicker.getDocumentAsync({
			multiple: true,
			copyToCacheDirectory: true,
		}).catch(() => null);
		if (!res || res.canceled) return;
		const ok = res.assets.filter((f) => {
			const max = maxUpload(f.mimeType ?? "");
			if ((f.size ?? 0) <= max) return true;
			toast.error(`${f.name} is too big`, {
				desc: `${max / 1024 / 1024} MB is the limit for this kind of file.`,
			});
			return false;
		});
		setFiles((fs) => [...fs, ...ok].slice(0, MAX_FILES));
	};
	const ready =
		!voice.recording && (!!text.trim() || (!editing && files.length > 0));
	const submit = () => {
		const body = text.trim();
		if (!ready) return;
		// only the people still named in the text
		const ids = picked.filter((id) => {
			const name = members.find((m) => m.id === id)?.name;
			return name && body.includes(`@${name}`);
		});
		setText("");
		setCaret(0);
		setPicked([]);
		setFiles([]);
		onSend(body, ids, editing ? [] : files);
	};
	return (
		<View className="border-t border-border bg-background px-3 pt-2">
			{editing && (
				<View className="mb-2 flex-row items-center gap-2 px-1">
					<Icon name="solar:pen-linear" size={14} color={q.text2} />
					<Text
						className="flex-1 font-medium text-[13px]"
						style={{ color: q.text2 }}
					>
						Editing message
					</Text>
					<Pressable
						accessibilityRole="button"
						onPress={onCancelEdit}
						hitSlop={8}
					>
						<Text className="font-medium text-[13px]" style={{ color: accent }}>
							Cancel
						</Text>
					</Pressable>
				</View>
			)}
			{matches.length > 0 && (
				<View className="mb-2 overflow-hidden rounded-xl border border-border bg-surface">
					{matches.map((m) => (
						<Pressable
							key={m.id}
							accessibilityRole="button"
							onPress={() => pick(m)}
							className="flex-row items-center gap-2 px-3 py-2.5"
						>
							<Av name={m.name} image={m.image} />
							<Text className="flex-1 font-normal text-sm text-foreground">
								{m.name}
							</Text>
						</Pressable>
					))}
				</View>
			)}
			{files.length > 0 && !editing && (
				<ScrollView
					horizontal
					showsHorizontalScrollIndicator={false}
					className="mb-2"
					contentContainerClassName="gap-2"
				>
					{files.map((f) => (
						<View
							key={f.uri}
							className="h-14 flex-row items-center gap-2 overflow-hidden rounded-xl border border-border bg-surface pr-1"
						>
							{(f.mimeType ?? "").startsWith("image/") ? (
								<Image
									source={{ uri: f.uri }}
									accessibilityIgnoresInvertColors
									style={{ width: 56, height: 56 }}
								/>
							) : (
								<View className="max-w-40 flex-row items-center gap-2 pl-3">
									<Icon
										name={
											f.seconds != null
												? "solar:microphone-linear"
												: "solar:file-linear"
										}
										size={18}
										color={q.text2}
									/>
									<View className="min-w-0">
										<Text
											numberOfLines={1}
											className="font-medium text-[13px] text-foreground"
										>
											{f.name}
										</Text>
										<Text className="text-[11px]" style={{ color: q.text3 }}>
											{f.seconds != null ? clock(f.seconds) : kb(f.size ?? 0)}
										</Text>
									</View>
								</View>
							)}
							<Pressable
								accessibilityRole="button"
								accessibilityLabel={`Remove ${f.name}`}
								onPress={() => setFiles((fs) => fs.filter((x) => x !== f))}
								hitSlop={6}
								className="size-7 items-center justify-center"
							>
								<Icon
									name="solar:close-circle-linear"
									size={17}
									color={q.text3}
								/>
							</Pressable>
						</View>
					))}
				</ScrollView>
			)}
			<View className="flex-row items-end gap-2">
				{!editing && (
					<Pressable
						accessibilityRole="button"
						accessibilityLabel="Add files or photos"
						onPress={() => void attach()}
						disabled={files.length >= MAX_FILES}
						className="size-10 items-center justify-center"
					>
						<Icon name="solar:paperclip-linear" size={22} color={q.text2} />
					</Pressable>
				)}
				{voice.recording ? (
					<RecordingBar
						seconds={voice.seconds}
						onStop={(k) => void voice.stop(k)}
					/>
				) : (
					<TextInput
						accessibilityLabel="Message"
						placeholder={placeholder}
						placeholderTextColor={q.text3}
						value={text}
						onChangeText={(v) => {
							setText(v);
							setCaret(v.length);
							if (v) onTyping();
						}}
						onSelectionChange={(e) => setCaret(e.nativeEvent.selection.end)}
						multiline
						style={{ ...noOutline, maxHeight: 140 }}
						className="min-h-10 flex-1 rounded-2xl border border-border bg-field px-3 py-2.5 font-normal text-[15px] text-foreground"
					/>
				)}
				{!editing && !voice.recording && !text.trim() && (
					<Pressable
						accessibilityRole="button"
						accessibilityLabel="Record a voice note"
						onPress={() => void voice.start()}
						disabled={files.length >= MAX_FILES}
						className="size-10 items-center justify-center"
					>
						<Icon name="solar:microphone-linear" size={22} color={q.text2} />
					</Pressable>
				)}
				<Pressable
					accessibilityRole="button"
					accessibilityLabel={editing ? "Save" : "Send"}
					accessibilityState={{ disabled: !ready }}
					disabled={!ready}
					onPress={submit}
					className="size-10 items-center justify-center rounded-full"
					style={{ backgroundColor: accent, opacity: ready ? 1 : 0.5 }}
				>
					<Icon
						name={editing ? "solar:check-read-linear" : "solar:arrow-up-linear"}
						size={18}
						color={onAccent}
					/>
				</Pressable>
			</View>
		</View>
	);
}
