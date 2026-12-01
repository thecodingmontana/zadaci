import { useApolloClient, useMutation } from "@apollo/client/react";
import { useEffect, useState } from "react";
import { PublicLink } from "#/components/projects/public-link";
import {
	Menu,
	MenuContent,
	MenuItem,
	MenuSeparator,
	MenuTrigger,
} from "#/components/q/menu";
import { Modal } from "#/components/q/modal";
import {
	NOTE,
	type NoteItem,
	TOGGLE_NOTE_FAVORITE,
	UPDATE_NOTE,
} from "@zadaci/shared/graphql/note-operations";
import { docToMarkdown, download, fileName } from "@zadaci/shared/lib/export";
import { ago } from "@zadaci/shared/lib/time";
import { toast } from "#/lib/toast";
import { cn } from "@zadaci/shared/lib/utils";
import { NoteMenu } from "./notes-tree";

// The note's controls in the top bar, like Notion's: when it was edited (a spinner while
// saving), who can see it, a star, and the page menu.

const edited = (iso: string, now: number) =>
	`Edited ${ago(iso, new Date(now))}`;

export function NoteActions({
	slug,
	note,
	saving,
	failed,
	isAuthor,
	onAdd,
}: {
	slug: string;
	note: NoteItem;
	saving: boolean;
	failed: boolean;
	/** only the author can make a page private or shared */
	isAuthor: boolean;
	/** adds a page inside this one */
	onAdd: () => void;
}) {
	// "2m ago" moves on by itself
	const [now, setNow] = useState(() => Date.now());
	useEffect(() => {
		const id = setInterval(() => setNow(Date.now()), 30_000);
		return () => clearInterval(id);
	}, []);
	// oxlint-disable-next-line react-hooks/exhaustive-deps -- a fresh save restarts the clock
	useEffect(() => setNow(Date.now()), [note.updatedAt]);

	const [updateNote] = useMutation(UPDATE_NOTE);
	const client = useApolloClient();
	const [publicOpen, setPublicOpen] = useState(false);
	// the saved copy from the server, so it's exactly what everyone else sees
	const exportMarkdown = () =>
		toast
			.promise(
				client
					.query({
						query: NOTE,
						variables: { slug, id: note.id },
						fetchPolicy: "network-only",
					})
					.then(({ data }) => {
						if (!data?.note) throw new Error("Page not found");
						download(
							fileName(note.title || "Untitled", "md"),
							docToMarkdown(note.title, data.note.doc),
							"text/markdown;charset=utf-8",
						);
					}),
				{
					loading: "Preparing Markdown…",
					success: "Downloaded as Markdown",
					error: "Couldn't export the page",
				},
			)
			.catch(() => {});
	const [toggleFavorite] = useMutation(TOGGLE_NOTE_FAVORITE, {
		optimisticResponse: { toggleNoteFavorite: !note.isFavorite },
		update: (cache, { data }) =>
			cache.modify({
				id: cache.identify({ __typename: "Note", id: note.id }),
				fields: { isFavorite: () => !!data?.toggleNoteFavorite },
			}),
	});

	const star = () =>
		toggleFavorite({ variables: { slug, id: note.id } }).catch((error: Error) =>
			toast.error("Couldn't update favorites", { desc: error.message }),
		);
	const share = (isPrivate: boolean) =>
		toast
			.promise(
				updateNote({
					variables: { slug, id: note.id, patch: { isPrivate } },
					optimisticResponse: { updateNote: { ...note, isPrivate } },
				}),
				{
					loading: isPrivate
						? "Making it private…"
						: "Sharing with the workspace…",
					success: isPrivate
						? "Only you can see this page"
						: "Workspace members can see this page",
					error: "Couldn't change who can see it",
				},
			)
			.catch(() => {});

	return (
		<>
			<span className="note-status faint" aria-live="polite">
				{saving && (
					<>
						<span
							className="icon-[hugeicons--loading-03] size-3.5 animate-spin"
							aria-hidden="true"
						/>
						<span className="sr">Saving</span>
					</>
				)}
				<span className="hide-m">
					{failed ? "Not saved" : edited(note.updatedAt, now)}
				</span>
			</span>
			<Menu>
				<MenuTrigger
					className="btn btn-ghost btn-sm hide-m"
					disabled={!isAuthor}
					data-tip={isAuthor ? undefined : "Only the author can change this"}
				>
					<span
						className={cn(
							note.isPrivate
								? "icon-[solar--lock-keyhole-minimalistic-linear]"
								: "icon-[solar--users-group-rounded-linear]",
							"size-3.5",
						)}
						aria-hidden="true"
					/>
					<span className="hide-m">
						{note.isPrivate ? "Private" : "Workspace"}
					</span>
					{isAuthor && (
						<span
							className="icon-[solar--alt-arrow-down-linear] size-3"
							aria-hidden="true"
						/>
					)}
				</MenuTrigger>
				<MenuContent width={250} align="end">
					<MenuItem
						icon="icon-[solar--users-group-rounded-linear]"
						checked={!note.isPrivate}
						onSelect={() => note.isPrivate && share(false)}
					>
						<span className="grow">
							<span className="block">Workspace</span>
							<span className="block faint" style={{ fontSize: 11.5 }}>
								Members can see and edit it
							</span>
						</span>
					</MenuItem>
					<MenuItem
						icon="icon-[solar--lock-keyhole-minimalistic-linear]"
						checked={note.isPrivate}
						onSelect={() => !note.isPrivate && share(true)}
					>
						<span className="grow">
							<span className="block">Private</span>
							<span className="block faint" style={{ fontSize: 11.5 }}>
								Only you, with the pages inside it
							</span>
						</span>
					</MenuItem>
				</MenuContent>
			</Menu>
			<button
				type="button"
				className={cn("ibtn ibtn-sm hide-m", note.isFavorite && "starred")}
				aria-label={
					note.isFavorite ? "Remove from favorites" : "Add to favorites"
				}
				aria-pressed={note.isFavorite}
				data-tip={
					note.isFavorite ? "Remove from favorites" : "Add to favorites"
				}
				onClick={star}
			>
				<span
					className={cn(
						note.isFavorite
							? "icon-[solar--star-bold]"
							: "icon-[solar--star-linear]",
						"size-4",
					)}
					aria-hidden="true"
				/>
			</button>
			<NoteMenu slug={slug} note={note} onAdd={onAdd} className="ibtn ibtn-sm">
				<div className="mh">
					{failed ? "Not saved" : edited(note.updatedAt, now)}
				</div>
				<MenuItem
					icon={
						note.isFavorite
							? "icon-[solar--star-bold]"
							: "icon-[solar--star-linear]"
					}
					onSelect={star}
				>
					{note.isFavorite ? "Remove from favorites" : "Add to favorites"}
				</MenuItem>
				{isAuthor && (
					<MenuItem
						icon={
							note.isPrivate
								? "icon-[solar--users-group-rounded-linear]"
								: "icon-[solar--lock-keyhole-minimalistic-linear]"
						}
						onSelect={() => share(!note.isPrivate)}
					>
						{note.isPrivate ? "Share with the workspace" : "Make private"}
					</MenuItem>
				)}
				{note.canDelete && !note.isPrivate && (
					<MenuItem
						icon="icon-[solar--global-linear]"
						onSelect={() => setPublicOpen(true)}
					>
						Public link…
					</MenuItem>
				)}
				<MenuItem
					icon="icon-[solar--file-download-linear]"
					onSelect={exportMarkdown}
				>
					Export as Markdown
				</MenuItem>
				<MenuSeparator />
			</NoteMenu>
			<Modal
				open={publicOpen}
				onOpenChange={setPublicOpen}
				title="Share publicly"
				size="sm"
			>
				<div className="modal-b">
					<PublicLink slug={slug} kind="note" id={note.id} />
				</div>
			</Modal>
		</>
	);
}
