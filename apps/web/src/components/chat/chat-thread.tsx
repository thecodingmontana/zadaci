import { useApolloClient, useQuery } from "@apollo/client/react";
import { useEffect, useRef, useState } from "react";
import {
	CHAT_MESSAGES,
	type ChatMessage,
} from "@zadaci/shared/graphql/chat-operations";
import { cn } from "@zadaci/shared/lib/utils";
import { groupedWith } from "@zadaci/shared/lib/chat";
import {
	Composer,
	type Mentionable,
	MessageRow,
	MessagesSkeleton,
} from "./chat-message";
import { OutboxRow, useOutbox } from "./chat-outbox";

// A thread beside the conversation: the message it started from, its replies, and a box to reply.
// New replies arrive through the conversation's live channel, which refetches this query too.

export function ThreadPanel({
	slug,
	parent,
	me,
	people,
	onClose,
	onChange,
	closing,
}: {
	slug: string;
	parent: ChatMessage;
	me: { name: string; image: string | null } | undefined;
	/** who can be @mentioned in it */
	people: Mentionable[];
	onClose: () => void;
	/** on its way out: plays the closing animation */
	closing?: boolean;
	/** a reply landed: the conversation's reply counts change */
	onChange: () => void;
}) {
	const client = useApolloClient();
	const variables = { slug, channelId: parent.channelId, parentId: parent.id };
	const { data, refetch } = useQuery(CHAT_MESSAGES, { variables });
	const replies = data?.chatMessages ?? [];
	const outbox = useOutbox({
		slug,
		channelId: parent.channelId,
		parentId: parent.id,
		onSent: (message) => {
			client.cache.updateQuery({ query: CHAT_MESSAGES, variables }, (prev) =>
				prev?.chatMessages.some((m) => m.id === message.id)
					? prev
					: { chatMessages: [...(prev?.chatMessages ?? []), message] },
			);
			onChange();
		},
	});
	const list = useRef<HTMLDivElement>(null);
	// one of your messages here being edited in the reply box
	const [editing, setEditing] = useState<ChatMessage | null>(null);

	// oxlint-disable-next-line react-hooks/exhaustive-deps -- follow new replies down
	useEffect(() => {
		const el = list.current;
		if (el) el.scrollTop = el.scrollHeight;
	}, [replies.length]);

	return (
		<aside
			className={cn("chat-side chat-thread", closing && "closing")}
			aria-label="Thread"
		>
			<div className="chat-side-h">
				<b>Thread</b>
				<span className="sp" />
				<button
					type="button"
					className="ibtn ibtn-sm"
					aria-label="Close thread"
					onClick={onClose}
				>
					<span
						className="icon-[solar--close-circle-linear] size-4"
						aria-hidden="true"
					/>
				</button>
			</div>
			<div className="chat-thread-msgs" ref={list}>
				<MessageRow
					slug={slug}
					message={parent}
					grouped={false}
					onChange={onClose}
					onEdit={() => setEditing(parent)}
				/>
				<div className="chat-thread-sep">
					<span>
						{replies.length
							? `${replies.length} ${replies.length === 1 ? "reply" : "replies"}`
							: "No replies yet"}
					</span>
				</div>
				{!data && <MessagesSkeleton />}
				{replies.map((m, i) => (
					<MessageRow
						key={m.id}
						slug={slug}
						message={m}
						grouped={groupedWith(m, replies[i - 1])}
						onChange={() => {
							void refetch();
							onChange();
						}}
						onEdit={() => setEditing(m)}
					/>
				))}
				{outbox.items.map((item, i) => (
					<OutboxRow
						key={item.id}
						item={item}
						me={me}
						waiting={outbox.items.slice(0, i).some((x) => x.failed)}
						onRetry={() => outbox.retry(item.id)}
						onDiscard={() => outbox.discard(item.id)}
					/>
				))}
			</div>
			<Composer
				slug={slug}
				placeholder="Reply…"
				people={people}
				editing={editing}
				onEditEnd={() => {
					setEditing(null);
					void refetch();
					onChange();
				}}
				onSend={(body, files, mentionIds, shares) =>
					outbox.send(body, files, mentionIds, shares)
				}
			/>
		</aside>
	);
}
