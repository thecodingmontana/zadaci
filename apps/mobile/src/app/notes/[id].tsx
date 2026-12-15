import { router, useLocalSearchParams } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { Button, Skeleton, useThemeColor } from "heroui-native";
import { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useUniwind } from "uniwind";
import {
	DELETE_NOTE,
	NOTE,
	NOTE_EMBED,
	NOTE_PEOPLE,
	NOTES,
	type NoteDetail,
	TOGGLE_NOTE_FAVORITE,
	UPDATE_NOTE,
} from "@zadaci/shared/graphql/note-operations";
import { toast } from "@zadaci/shared/lib/toast";
import { noteTitle } from "@zadaci/shared/lib/note-tree";
import { Icon } from "@/icons";
import { graphql } from "@/lib/api";
import { afterSent, isWaiting, queueIfOffline, queueOp } from "@/lib/outbox";
import { loadQuery, useQuery } from "@/lib/query";
import { currentAccent } from "@/lib/theme";
import { useOwner } from "@/lib/use-data";
import { EmojiPicker } from "@/chat/emoji";
import { useWorkspace } from "@/lib/workspaces";
import { BlockSheet } from "@/notes/block-sheet";
import { CommentsSheet } from "@/notes/comments-sheet";
import { CoverSheet } from "@/notes/cover-sheet";
import NoteEditor, {
	type BlockAnswer,
	type BlockAsk,
	type NotePatch,
} from "@/notes/editor";
import { ConfirmModal } from "@/settings/confirm";
import { TopBar } from "@/workspace/shell";
import { projectColor } from "@/workspace/parts";
import { statusColor, useQ } from "@/workspace/task-bits";

// A note's page (the website's routes/_authed/w/$slug/notes.$noteId.tsx): the website's editor in
// a webview (notes/editor.tsx), saved here as you type, one save at a time.

type Status = "saved" | "saving" | "offline" | "conflict" | "error";

export default function NotePage() {
	const { id } = useLocalSearchParams<{ id: string }>();
	const slug = useWorkspace();
	const vars = slug && id ? { slug, id } : null;
	const note = useQuery(NOTE, vars);
	const notes = useQuery(NOTES, slug ? { slug } : null);
	const people = useQuery(NOTE_PEOPLE, slug ? { slug } : null);
	const { theme } = useUniwind();
	const q = useQ();
	const [deleting, setDeleting] = useState(false);
	// the editor opens on the page as it was then; it owns it after that (the website does too)
	const [opened, setOpened] = useState<NoteDetail>();
	const [round, setRound] = useState(0);
	// the page asks for an icon or a cover; the sheet answers it (undefined: closed)
	const [asking, setAsking] = useState<{
		kind: "icon" | "cover";
		has: boolean;
		answer: (value: string | null | undefined) => void;
	}>();
	const ask = (kind: "icon" | "cover", has: boolean) =>
		new Promise<string | null | undefined>((answer) =>
			setAsking({ kind, has, answer }),
		);
	const reply = (value: string | null | undefined) => {
		asking?.answer(value);
		setAsking(undefined);
	};
	// a "/" block asks for its link, item, image, file, emoji or formula; the sheet answers it
	const [block, setBlock] = useState<{
		ask: BlockAsk;
		answer: (value?: BlockAnswer) => void;
	}>();
	const askBlock = (ask: BlockAsk) =>
		new Promise<BlockAnswer | undefined>((answer) => setBlock({ ask, answer }));
	const answerBlock = (value?: BlockAnswer) => {
		block?.answer(value);
		setBlock(undefined);
	};
	const [commenting, setCommenting] = useState(false);
	// which opening of the editor has painted (see onReady)
	const [drawn, setDrawn] = useState<string>();
	const background = useThemeColor("background");
	const skeleton = (
		<View className="gap-4 px-5 pt-8">
			<Skeleton className="h-9 w-3/5 rounded-lg" />
			<Skeleton className="h-4 w-full rounded-md" />
			<Skeleton className="h-4 w-4/5 rounded-md" />
			<Skeleton className="h-4 w-2/3 rounded-md" />
		</View>
	);
	const owner = useOwner();
	// a live card's details: saved answers first (at once, offline too), the server's otherwise
	const lookup = async (kind: string, itemId: string) => {
		if (!owner || !slug) return null;
		const { noteEmbed: e } = await loadQuery(owner, NOTE_EMBED, {
			slug,
			kind,
			id: itemId,
		});
		if (!e) return null;
		return {
			title: e.title,
			sub: e.sub,
			color:
				kind === "project"
					? projectColor(e.status)
					: statusColor(q, e.status ?? "todo"),
			done: e.status === "completed",
			emoji: kind === "note" ? e.status : null,
		};
	};
	const data = note.data?.note;
	if (data && opened?.id !== data.id) setOpened(data);
	const live = notes.data?.notes.find((n) => n.id === id);
	const fav = live?.isFavorite ?? data?.isFavorite ?? false;

	const save = useSave(slug, id, opened?.updatedAt);
	const openComments = data?.comments.filter((c) => !c.resolved).length ?? 0;

	const star = () =>
		slug &&
		notes
			.change(
				() => graphql(TOGGLE_NOTE_FAVORITE, { slug, id }),
				(d) => {
					const x = d.notes.find((y) => y.id === id);
					if (x) x.isFavorite = !x.isFavorite;
				},
			)
			.catch((e: Error) =>
				toast.error("Couldn't change the star", { desc: e.message }),
			);

	const action = (
		icon: Parameters<typeof Icon>[0]["name"],
		label: string,
		color: string,
		onPress: () => void,
	) => (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={label}
			onPress={onPress}
			className="size-9 items-center justify-center rounded-lg"
		>
			<Icon name={icon} size={18} color={color} />
		</Pressable>
	);

	return (
		<View className="flex-1 bg-background">
			<TopBar back title={opened ? noteTitle(opened) : undefined} />
			<View className="flex-row items-center gap-1 border-b border-border px-3 pb-1.5">
				<View className="min-w-0 flex-1 px-2">
					{opened && <SaveStatus status={save.status} />}
				</View>
				{action(
					fav ? "solar:star-bold" : "solar:star-linear",
					fav ? "Unstar" : "Star",
					fav ? q.amber : q.text2,
					() => void star(),
				)}
				{data &&
					(data.canComment || data.comments.length > 0) &&
					action(
						"solar:chat-round-line-linear",
						`Comments${openComments ? `, ${openComments} open` : ""}`,
						q.text2,
						() => setCommenting(true),
					)}
				{data?.canDelete &&
					action("solar:trash-bin-minimalistic-linear", "Delete", q.text2, () =>
						setDeleting(true),
					)}
			</View>
			{save.status === "conflict" && (
				<View
					className="mx-4 mt-3 flex-row items-center gap-2.5 rounded-xl px-3 py-2.5"
					style={{ backgroundColor: `${q.amber}24` }}
				>
					<Icon name="solar:danger-triangle-linear" size={16} color={q.amber} />
					<Text className="min-w-0 flex-1 text-[13px] text-foreground">
						Someone else changed this page. Reload to see their version.
					</Text>
					<Button
						size="sm"
						variant="secondary"
						onPress={() =>
							void note.reload().then(() => {
								setOpened(undefined);
								save.reset();
								setRound((r) => r + 1);
							})
						}
					>
						<Button.Label>Reload</Button.Label>
					</Button>
				</View>
			)}
			{opened && slug ? (
				<View className="flex-1">
					<NoteEditor
						key={`${opened.id}.${round}`}
						doc={opened.doc}
						title={opened.title}
						icon={opened.icon}
						cover={opened.cover}
						coverY={opened.coverY}
						pickIcon={(has) => ask("icon", has)}
						pickCover={(has) => ask("cover", has)}
						editable={opened.canEdit && save.status !== "conflict"}
						dark={theme === "dark"}
						accent={currentAccent()}
						people={people.data?.workspace?.members ?? []}
						onChange={async (patch) => save.queue(patch)}
						onBlocked={async () => {
							toast.info("Open this page on the website to edit it");
						}}
						openLink={async (url) => {
							await WebBrowser.openBrowserAsync(url).catch(() => {});
						}}
						openItem={async (kind, itemId) => openItem(kind, itemId)}
						askBlock={askBlock}
						lookup={lookup}
						onReady={async () => setDrawn(`${opened.id}.${round}`)}
						dom={{
							// the web view is white until its page paints: hidden (on the theme's
							// background) under the skeleton until the editor says it's drawn
							style: { flex: 1, backgroundColor: background },
							containerStyle: {
								flex: 1,
								opacity: drawn === `${opened.id}.${round}` ? 1 : 0,
							},
							keyboardDisplayRequiresUserAction: false,
						}}
					/>
					{drawn !== `${opened.id}.${round}` && (
						<View style={StyleSheet.absoluteFill}>{skeleton}</View>
					)}
				</View>
			) : note.error && !data ? (
				<Text className="px-5 pt-6 text-sm text-muted">
					Couldn't open this page. {note.error}
				</Text>
			) : note.data && !data ? (
				<Text className="px-5 pt-6 text-sm text-muted">
					This page doesn't exist or you can't see it.
				</Text>
			) : (
				skeleton
			)}
			{asking?.kind === "icon" && (
				<View style={[StyleSheet.absoluteFill, { zIndex: 10 }]}>
					<EmojiPicker
						onClose={() => reply(undefined)}
						onPick={reply}
						onRemove={asking.has ? () => reply(null) : undefined}
					/>
				</View>
			)}
			{asking?.kind === "cover" && (
				<View style={[StyleSheet.absoluteFill, { zIndex: 10 }]}>
					<CoverSheet
						slug={slug ?? ""}
						noteId={id}
						hasCover={asking.has}
						onPick={reply}
						onClose={() => reply(undefined)}
					/>
				</View>
			)}
			{block && slug && (
				<View style={[StyleSheet.absoluteFill, { zIndex: 10 }]}>
					<BlockSheet
						slug={slug}
						noteId={id}
						ask={block.ask}
						onDone={answerBlock}
					/>
				</View>
			)}
			{commenting && data && slug && (
				<View style={[StyleSheet.absoluteFill, { zIndex: 10 }]}>
					<CommentsSheet
						slug={slug}
						note={data}
						me={people.data?.workspace?.members.find((m) => m.isMe)}
						change={(send, edit) =>
							note.change(send, (d) => {
								if (d.note) edit(d.note);
							})
						}
						onClose={() => setCommenting(false)}
					/>
				</View>
			)}
			{slug && (
				<ConfirmModal
					open={deleting}
					onOpenChange={setDeleting}
					title="Delete this page?"
					body="The page and the pages inside it go to the trash."
					ok="Delete"
					danger
					onConfirm={async () => {
						try {
							await graphql(DELETE_NOTE, { slug, id });
							void notes.reload();
							router.back();
						} catch (e) {
							toast.error("Couldn't delete the page", {
								desc: (e as Error).message,
							});
						}
					}}
				/>
			)}
		</View>
	);
}

function openItem(kind: string, id: string) {
	if (kind === "task") router.push({ pathname: "/task/[id]", params: { id } });
	else if (kind === "project")
		router.push({ pathname: "/p/[id]", params: { id } });
	else if (kind === "note") router.push(`/notes/${id}`);
	else if (kind === "bookmark") router.push("/bookmarks");
}

function SaveStatus({ status }: { status: Status }) {
	const q = useQ();
	const [text, color] = {
		saved: ["Saved", q.text3],
		saving: ["Saving…", q.text3],
		offline: ["Saved on this phone", q.text3],
		conflict: ["Not saved", q.amber],
		error: ["Couldn't save", q.red],
	}[status];
	return (
		<Text className="font-medium text-[13px]" style={{ color }}>
			{text}
		</Text>
	);
}

/**
 * Saves what the editor hands over, one save at a time and in order (a slow save can't land after
 * a newer one), each saying which version it edits so the server refuses a page changed elsewhere.
 */
function useSave(
	slug: string | null | undefined,
	id: string,
	openedAt?: string,
) {
	const [status, setStatus] = useState<Status>("saved");
	const pending = useRef<NotePatch>({});
	const base = useRef<string | undefined>(undefined);
	const chain = useRef<Promise<void>>(Promise.resolve());
	useEffect(() => {
		if (base.current === undefined && openedAt) base.current = openedAt;
	}, [openedAt]);

	const owner = useOwner();
	const merge = `note:${id}`;
	// a save kept offline went through: the page's version is the server's new one
	useEffect(() => {
		afterSent.set(merge, (data) => {
			base.current = (
				data as { updateNote: { updatedAt: string } }
			).updateNote.updatedAt;
			setStatus((s) => (s === "offline" ? "saved" : s));
		});
		return () => {
			afterSent.delete(merge);
		};
	}, [merge]);

	const send = async () => {
		const patch = pending.current;
		if (!slug || !Object.keys(patch).length) return;
		pending.current = {};
		const vars = { slug, id, patch, baseUpdatedAt: base.current };
		try {
			// while an offline save of this page waits, later ones join it (one version, in order)
			if (owner && isWaiting(owner, merge)) {
				await queueOp(
					owner,
					{ query: UPDATE_NOTE.loc?.source.body ?? "", variables: vars },
					{ merge },
				);
				setStatus("offline");
				return;
			}
			const { updateNote } = await graphql(UPDATE_NOTE, vars);
			base.current = updateNote.updatedAt;
			setStatus(Object.keys(pending.current).length ? "saving" : "saved");
		} catch (e) {
			if ((e as { code?: string }).code === "CONFLICT") {
				setStatus("conflict");
				return;
			}
			if (await queueIfOffline(owner, e, { merge })) {
				setStatus("offline");
				return;
			}
			// keep the edits; the next change sends them again
			pending.current = { ...patch, ...pending.current };
			setStatus("error");
			toast.error("Couldn't save the page", { desc: (e as Error).message });
		}
	};
	return {
		status,
		queue: (patch: NotePatch) => {
			pending.current = { ...pending.current, ...patch };
			setStatus("saving");
			chain.current = chain.current.then(send);
		},
		reset: () => {
			pending.current = {};
			base.current = undefined;
			setStatus("saved");
		},
	};
}
