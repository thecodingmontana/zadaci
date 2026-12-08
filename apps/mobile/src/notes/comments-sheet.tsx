import { Button, useThemeColor } from "heroui-native";
import { useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import {
	ADD_NOTE_COMMENT,
	type NoteComment,
	type NoteDetail,
	type NotePerson,
	RESOLVE_NOTE_COMMENT,
} from "@zadaci/shared/graphql/note-operations";
import { DELETE_COMMENT } from "@zadaci/shared/graphql/operations";
import { ago } from "@zadaci/shared/lib/time";
import { toast } from "@zadaci/shared/lib/toast";
import { Icon } from "@/icons";
import { graphql } from "@/lib/api";
import { Sheet } from "@/workspace/sheet";
import { Av, noOutline, useQ } from "@/workspace/task-bits";

// A page's comments, as the website's NoteComments (components/notes/note-comments.tsx): open
// ones first, resolved ones folded away, and a box to add one. Posting, resolving and deleting
// show at once and are put back, with a toast, if the server refuses.

/** Edits the page's saved answer at once while `send` runs (the screen's useQuery change). */
export type ChangeNote = (
	send: () => Promise<unknown>,
	edit: (note: NoteDetail) => void,
) => Promise<void>;

export function CommentsSheet({
	slug,
	note,
	me,
	change,
	onClose,
}: {
	slug: string;
	note: NoteDetail;
	me?: NotePerson;
	change: ChangeNote;
	onClose: () => void;
}) {
	const q = useQ();
	const onAccent = useThemeColor("accent-foreground");
	const [showResolved, setShowResolved] = useState(false);
	const [text, setText] = useState("");
	const open = note.comments.filter((c) => !c.resolved);
	const resolved = note.comments.filter((c) => c.resolved);

	const post = () => {
		const body = text.trim();
		if (!body) return;
		setText("");
		const draft: NoteComment = {
			id: `new-${Date.now()}`,
			text: body,
			createdAt: new Date().toISOString(),
			author: me ? { id: me.userId, name: me.name, image: me.image } : null,
			authorMemberId: me?.id ?? null,
			isMine: true,
			reactions: [],
			quote: null,
			parentId: null,
			resolved: false,
		};
		change(
			() => graphql(ADD_NOTE_COMMENT, { slug, noteId: note.id, text: body }),
			(n) => {
				n.comments.push(draft);
			},
		).catch((e: Error) => {
			// the text comes back so nothing typed is lost
			setText((t) => t || body);
			toast.error("Couldn't post the comment", { desc: e.message });
		});
	};

	const row = (c: NoteComment) => {
		const mayChange = c.isMine || note.canDelete;
		const sending = c.id.startsWith("new-");
		return (
			<View
				key={c.id}
				className="flex-row gap-2.5 py-2.5"
				style={{ opacity: c.resolved || sending ? 0.6 : 1 }}
			>
				<Av name={c.author?.name ?? "?"} image={c.author?.image} size={26} />
				<View className="min-w-0 flex-1 gap-0.5">
					<View className="flex-row items-center gap-1.5">
						<Text
							numberOfLines={1}
							className="shrink font-semibold text-[13px] text-foreground"
						>
							{c.author?.name ?? "Someone"}
						</Text>
						<Text className="font-normal text-xs" style={{ color: q.text3 }}>
							{sending ? "Sending…" : ago(c.createdAt)}
							{c.resolved ? " · Resolved" : ""}
						</Text>
						<View className="flex-1" />
						{mayChange && !sending && (
							<>
								<Pressable
									accessibilityRole="button"
									accessibilityLabel={
										c.resolved ? "Reopen comment" : "Resolve comment"
									}
									hitSlop={8}
									onPress={() =>
										change(
											() =>
												graphql(RESOLVE_NOTE_COMMENT, {
													slug,
													id: c.id,
													resolved: !c.resolved,
												}),
											(n) => {
												const x = n.comments.find((y) => y.id === c.id);
												if (x) x.resolved = !x.resolved;
											},
										).catch((e: Error) =>
											toast.error("Couldn't update the comment", {
												desc: e.message,
											}),
										)
									}
									className="size-7 items-center justify-center"
								>
									<Icon
										name={
											c.resolved
												? "solar:restart-linear"
												: "solar:check-circle-linear"
										}
										size={15}
										color={q.text2}
									/>
								</Pressable>
								<Pressable
									accessibilityRole="button"
									accessibilityLabel="Delete comment"
									hitSlop={8}
									onPress={() =>
										change(
											() => graphql(DELETE_COMMENT, { slug, id: c.id }),
											(n) => {
												n.comments = n.comments.filter((y) => y.id !== c.id);
											},
										)
											.then(() => toast.success("Comment deleted"))
											.catch((e: Error) =>
												toast.error("Couldn't delete the comment", {
													desc: e.message,
												}),
											)
									}
									className="size-7 items-center justify-center"
								>
									<Icon
										name="solar:trash-bin-minimalistic-linear"
										size={14}
										color={q.text2}
									/>
								</Pressable>
							</>
						)}
					</View>
					{c.quote && (
						<Text
							className="border-l-2 border-border pl-2 font-normal text-[13px]"
							style={{ color: q.text2 }}
						>
							{c.quote}
						</Text>
					)}
					<Text className="font-normal text-sm leading-5 text-foreground">
						{c.text}
					</Text>
				</View>
			</View>
		);
	};

	return (
		<Sheet
			title={`Comments${open.length ? ` · ${open.length}` : ""}`}
			onClose={onClose}
			footer={
				note.canComment && (
					<View className="flex-row items-end gap-2">
						<TextInput
							accessibilityLabel="Comment"
							value={text}
							onChangeText={setText}
							placeholder="Comment on this page…"
							placeholderTextColor={q.text3}
							multiline
							style={noOutline}
							className="max-h-32 min-h-11 flex-1 rounded-xl border border-border bg-field px-3 py-2.5 font-normal text-[15px] text-foreground"
						/>
						<Button
							isIconOnly
							accessibilityLabel="Post comment"
							isDisabled={!text.trim()}
							onPress={post}
						>
							<Icon name="solar:arrow-up-linear" size={18} color={onAccent} />
						</Button>
					</View>
				)
			}
		>
			<ScrollView
				className="max-h-[60vh]"
				contentContainerClassName="px-4 pb-2"
				keyboardShouldPersistTaps="handled"
			>
				{!open.length && !showResolved && (
					<Text className="py-3 font-normal text-sm" style={{ color: q.text3 }}>
						No open comments.
					</Text>
				)}
				{open.map(row)}
				{resolved.length > 0 && (
					<Pressable
						accessibilityRole="button"
						accessibilityState={{ expanded: showResolved }}
						onPress={() => setShowResolved((v) => !v)}
						className="py-2.5"
					>
						<Text
							className="font-medium text-[13px]"
							style={{ color: q.text2 }}
						>
							{showResolved ? "Hide resolved" : "Show resolved"} ·{" "}
							{resolved.length}
						</Text>
					</Pressable>
				)}
				{showResolved && resolved.map(row)}
			</ScrollView>
		</Sheet>
	);
}
