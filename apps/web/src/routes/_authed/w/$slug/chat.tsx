import { createFileRoute } from "@tanstack/react-router";
import { oneOf, search, str, type Search } from "#/lib/search";
import { ChatView } from "#/components/chat/chat-view";
import { wsTitle } from "@zadaci/shared/lib/seo";

const searchParams = search((s: Search) => ({
	c: str(s.c, 16),
	new: oneOf(s.new, ["channel"]),
	/** opened from Pinned or Favourites: that copy of it is highlighted */
	via: oneOf(s.via, ["pin", "fav"]),
	/** a message to open at (from a notification) */
	m: str(s.m, 16),
}));

export const Route = createFileRoute("/_authed/w/$slug/chat")({
	validateSearch: searchParams,
	head: ({ matches }) => ({ meta: [{ title: wsTitle(matches, "Chat") }] }),
	component: ChatPage,
});

function ChatPage() {
	const { slug } = Route.useParams();
	const { c, new: starting, via, m } = Route.useSearch();
	return (
		<ChatView
			slug={slug}
			channelId={c}
			starting={starting}
			via={via}
			messageId={m}
		/>
	);
}
