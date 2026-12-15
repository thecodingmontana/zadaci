import { useThemeColor } from "heroui-native";
import { Fragment, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import {
	type ActivityItem,
	ADD_COMMENT,
	DELETE_COMMENT,
	REACT_TO_COMMENT,
	type SettingsMember,
	type TaskComment,
} from "@zadaci/shared/graphql/operations";
import { ago } from "@zadaci/shared/lib/time";
import { toast } from "@zadaci/shared/lib/toast";
import { escapeRe } from "@zadaci/shared/lib/files";
import { Icon } from "@/icons";
import { graphql } from "@/lib/api";
import { ConfirmModal } from "@/settings/confirm";
import { Av, noOutline, useQ } from "@/workspace/task-bits";
import type { TaskCtx } from "./task-fields";

// The comments and activity at the bottom of the task (website drawer-conversation.tsx); the
// composer sits at the bottom of the page, above the keyboard.

// shortcut: the usual reactions only; the website also has a full emoji picker
const EMOJI = ["👍", "❤️", "🎉", "👀", "🚀", "😄", "🙏", "✅"];

/** Comments | Activity, each with its count, and the open one below. */
export function Conversation({
	activity,
	fullAccess,
	...ctx
}: TaskCtx & { activity: ActivityItem[]; fullAccess: boolean }) {
	const q = useQ();
	const accent = useThemeColor("accent");
	const [tab, setTab] = useState<"comments" | "activity">("comments");
	const { t, members } = ctx;
	return (
		<View className="mt-6">
			<View className="mb-2 flex-row gap-4 border-b border-border">
				{(
					[
						["comments", "Comments", t.comments.length],
						["activity", "Activity", activity.length],
					] as const
				).map(([k, label, n]) => {
					const on = tab === k;
					return (
						<Pressable
							key={k}
							accessibilityRole="tab"
							accessibilityState={{ selected: on }}
							onPress={() => setTab(k)}
							className="flex-row items-center gap-1.5 pb-2"
							style={{
								borderBottomWidth: 2,
								borderBottomColor: on ? accent : "transparent",
							}}
						>
							<Text
								className="font-medium text-sm"
								style={{ color: on ? accent : q.text2 }}
							>
								{label}
							</Text>
							<Text className="font-normal text-xs" style={{ color: q.text3 }}>
								{n}
							</Text>
						</Pressable>
					);
				})}
			</View>
			{tab === "comments" ? (
				t.comments.length ? (
					t.comments.map((c) => (
						<CommentItem key={c.id} c={c} fullAccess={fullAccess} {...ctx} />
					))
				) : (
					<Text
						className="my-2.5 font-normal text-sm"
						style={{ color: q.text3 }}
					>
						No comments yet. Start the conversation.
					</Text>
				)
			) : (
				<ActivityLines t={t} activity={activity} members={members} />
			)}
		</View>
	);
}

/** Comment text with @Name mentions in the accent. */
function CommentText({
	text,
	members,
}: {
	text: string;
	members: SettingsMember[];
}) {
	const accent = useThemeColor("accent");
	const names = members.map((m) => m.name).sort((a, b) => b.length - a.length);
	if (!names.length) return <>{text}</>;
	const escaped = names.map(escapeRe);
	// splitting on a captured group alternates plain text and mentions
	const parts = text.split(new RegExp(`(@(?:${escaped.join("|")}))`));
	// where each part starts in the text: a steady key
	const starts: number[] = [];
	let offset = 0;
	for (const part of parts) {
		starts.push(offset);
		offset += part.length;
	}
	return (
		<>
			{parts.map((part, i) => {
				const at = starts[i] ?? i;
				return i % 2 ? (
					<Text key={at} className="font-medium" style={{ color: accent }}>
						{part}
					</Text>
				) : (
					<Fragment key={at}>{part}</Fragment>
				);
			})}
		</>
	);
}

function CommentItem({
	c,
	fullAccess,
	slug,
	members,
	change,
}: TaskCtx & { c: TaskComment; fullAccess: boolean }) {
	const q = useQ();
	const accent = useThemeColor("accent");
	const [reacting, setReacting] = useState(false);
	const [deleting, setDeleting] = useState(false);
	// reactions stay quiet unless they fail: a toast per tap would be noise
	const toggle = (emoji: string) => {
		setReacting(false);
		change(
			() => graphql(REACT_TO_COMMENT, { slug, id: c.id, emoji }),
			(d) => {
				const x = d.comments.find((y) => y.id === c.id);
				if (!x) return;
				const me = members.find((m) => m.isMe)?.name ?? "You";
				const r = x.reactions.find((y) => y.emoji === emoji);
				if (r?.mine) {
					r.count -= 1;
					r.mine = false;
					r.names = r.names.filter((n) => n !== me);
					if (!r.count) x.reactions = x.reactions.filter((y) => y !== r);
				} else if (r) {
					r.count += 1;
					r.mine = true;
					r.names.push(me);
				} else x.reactions.push({ emoji, count: 1, mine: true, names: [me] });
			},
		).catch((error: Error) =>
			toast.error("Couldn't react", { desc: error.message }),
		);
	};
	return (
		<View className="flex-row gap-2.5 py-2.5">
			<Av name={c.author?.name ?? "?"} image={c.author?.image} size={28} />
			<View className="min-w-0 flex-1 gap-1">
				<View className="flex-row items-center gap-2">
					<Text className="font-semibold text-sm text-foreground">
						{c.author?.name ?? "Someone"}
					</Text>
					<Text className="font-normal text-xs" style={{ color: q.text3 }}>
						{ago(c.createdAt)}
					</Text>
					<View className="flex-1" />
					{(c.isMine || fullAccess) && (
						<Pressable
							accessibilityRole="button"
							accessibilityLabel="Delete comment"
							onPress={() => setDeleting(true)}
							hitSlop={8}
						>
							<Icon
								name="solar:trash-bin-minimalistic-linear"
								size={14}
								color={q.text3}
							/>
						</Pressable>
					)}
				</View>
				<Text
					selectable
					className="font-normal text-sm leading-5 text-foreground"
				>
					<CommentText text={c.text} members={members} />
				</Text>
				<View className="flex-row flex-wrap items-center gap-1.5 pt-0.5">
					{c.reactions.map((r) => (
						<Pressable
							key={r.emoji}
							accessibilityRole="button"
							accessibilityLabel={`${r.emoji} ${r.count}, ${r.names.join(", ")}`}
							onPress={() => toggle(r.emoji)}
							className="h-7 flex-row items-center gap-1 rounded-full border px-2"
							style={{
								borderColor: r.mine ? accent : q.borderStrong,
								...(r.mine && { backgroundColor: `${accent}1a` }),
							}}
						>
							<Text className="text-sm text-foreground">{r.emoji}</Text>
							<Text className="font-normal text-xs" style={{ color: q.text2 }}>
								{r.count}
							</Text>
						</Pressable>
					))}
					<Pressable
						accessibilityRole="button"
						accessibilityLabel="Add reaction"
						onPress={() => setReacting(!reacting)}
						className="h-7 w-9 items-center justify-center rounded-full border"
						style={{ borderColor: q.borderStrong }}
					>
						<Icon name="solar:smile-circle-linear" size={14} color={q.text3} />
					</Pressable>
				</View>
				{reacting && (
					<View className="mt-1 flex-row flex-wrap gap-1 self-start rounded-xl border border-border bg-surface p-1">
						{EMOJI.map((e) => (
							<Pressable
								key={e}
								accessibilityRole="button"
								accessibilityLabel={`React ${e}`}
								onPress={() => toggle(e)}
								className="size-9 items-center justify-center rounded-lg"
							>
								<Text className="text-lg text-foreground">{e}</Text>
							</Pressable>
						))}
					</View>
				)}
			</View>
			<ConfirmModal
				open={deleting}
				onOpenChange={setDeleting}
				title="Delete this comment?"
				body="It's removed for everyone. This can't be undone."
				ok="Delete comment"
				danger
				onConfirm={() =>
					void change(
						() => graphql(DELETE_COMMENT, { slug, id: c.id }),
						(d) => {
							d.comments = d.comments.filter((y) => y.id !== c.id);
						},
					).catch((error: Error) =>
						toast.error("Couldn't delete the comment", { desc: error.message }),
					)
				}
			/>
		</View>
	);
}

function ActivityLines({
	t,
	activity,
	members,
}: Pick<TaskCtx, "t" | "members"> & { activity: ActivityItem[] }) {
	const q = useQ();
	const meUser = members.find((m) => m.isMe)?.userId;
	const line = (
		key: string,
		icon: React.ReactNode,
		body: React.ReactNode,
		at: string,
	) => (
		<View key={key} className="flex-row items-start gap-2.5 py-2">
			<View className="w-5 items-center pt-0.5">{icon}</View>
			<Text className="min-w-0 flex-1 font-normal text-sm leading-5 text-foreground">
				{body}
			</Text>
			<Text className="font-normal text-xs" style={{ color: q.text3 }}>
				{ago(at)}
			</Text>
		</View>
	);
	return (
		<View className="pt-1">
			{activity.map((a) =>
				line(
					a.id,
					<Av name={a.actor?.name ?? "?"} image={a.actor?.image} size={18} />,
					<>
						<Text className="font-semibold">
							{a.actor
								? a.actor.id === meUser
									? "You"
									: a.actor.name
								: "Someone"}
						</Text>{" "}
						{a.verb.replace(/ of$/, "")}
						{a.extra ? ` ${a.extra}` : ""}
					</>,
					a.createdAt,
				),
			)}
			{line(
				"created",
				<Icon name="hugeicons:plus-sign" size={13} color={q.text3} />,
				"Task created",
				t.createdAt,
			)}
		</View>
	);
}

/** The comment box at the bottom: @ suggests people, posting adds it at once. */
export function Composer({ slug, t, members, change }: TaskCtx) {
	const q = useQ();
	const accent = useThemeColor("accent");
	const onAccent = useThemeColor("accent-foreground");
	const [text, setText] = useState("");
	const [caret, setCaret] = useState(0);
	const [sending, setSending] = useState(false);
	const me = members.find((m) => m.isMe);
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
	const pick = (name: string) => {
		const before = text.slice(0, caret).replace(/@[\w.-]*$/, `@${name} `);
		setText(before + text.slice(caret));
		setCaret(before.length);
	};
	async function submit() {
		const body = text.trim();
		if (!body || sending) return;
		setText("");
		setSending(true);
		try {
			await change(
				() => graphql(ADD_COMMENT, { slug, taskId: t.id, text: body }),
				(d) => {
					d.comments.push({
						id: `sending-${Date.now()}`,
						text: body,
						createdAt: new Date().toISOString(),
						author: me
							? { id: me.userId, name: me.name, image: me.image }
							: null,
						authorMemberId: me?.id ?? null,
						isMine: true,
						reactions: [],
					});
				},
			);
		} catch (error) {
			// put the text back so nothing typed is lost
			setText(body);
			toast.error("Couldn't post the comment", {
				desc: (error as Error).message,
			});
		}
		setSending(false);
	}
	if (!me) return null;
	return (
		<View className="border-t border-border bg-background px-3 pt-2">
			{matches.length > 0 && (
				<View className="mb-2 overflow-hidden rounded-xl border border-border bg-surface">
					{matches.map((m) => (
						<Pressable
							key={m.id}
							accessibilityRole="button"
							onPress={() => pick(m.name)}
							className="flex-row items-center gap-2 px-3 py-2.5"
						>
							<Av name={m.name} image={m.image} />
							<Text className="flex-1 font-normal text-sm text-foreground">
								{m.name}
							</Text>
							{m.title && (
								<Text
									className="font-normal text-xs"
									style={{ color: q.text3 }}
								>
									{m.title}
								</Text>
							)}
						</Pressable>
					))}
				</View>
			)}
			<View className="flex-row items-end gap-2">
				<Pressable
					accessibilityRole="button"
					accessibilityLabel="Mention"
					onPress={() => {
						const next = `${text}${text && !text.endsWith(" ") ? " " : ""}@`;
						setText(next);
						setCaret(next.length);
					}}
					className="size-10 items-center justify-center"
				>
					<Icon name="solar:mention-circle-linear" size={19} color={q.text2} />
				</Pressable>
				<TextInput
					accessibilityLabel="Comment"
					placeholder="Leave a comment… type @ to mention"
					placeholderTextColor={q.text3}
					value={text}
					onChangeText={(v) => {
						setText(v);
						setCaret(v.length);
					}}
					onSelectionChange={(e) => setCaret(e.nativeEvent.selection.end)}
					multiline
					style={{ ...noOutline, maxHeight: 120 }}
					className="min-h-10 flex-1 rounded-2xl border border-border bg-field px-3 py-2.5 font-normal text-sm text-foreground"
				/>
				<Pressable
					accessibilityRole="button"
					accessibilityLabel="Comment"
					accessibilityState={{ disabled: !text.trim() || sending }}
					disabled={!text.trim() || sending}
					onPress={submit}
					className="size-10 items-center justify-center rounded-full"
					style={{ backgroundColor: accent, opacity: text.trim() ? 1 : 0.5 }}
				>
					<Icon name="solar:arrow-up-linear" size={18} color={onAccent} />
				</Pressable>
			</View>
		</View>
	);
}
