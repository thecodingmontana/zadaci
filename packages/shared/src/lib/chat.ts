import type { ChatChannel, ChatMessage } from "../graphql/chat-operations";

// Chat helpers the website and the app both use.

/** A DM is named after the others in it (just you: "Your Name (You)"); a channel after itself. */
export const titleOf = (c: ChatChannel, meId: string | undefined) =>
	c.kind === "dm"
		? c.people
				.filter((p) => p.id !== meId)
				.map((p) => p.name)
				.join(", ") || `${c.people[0]?.name ?? "You"} (You)`
		: (c.name ?? "");

/** Same author within five minutes: shown as one block, without the name again. */
export const groupedWith = (m: ChatMessage, prev: ChatMessage | undefined) =>
	!!prev &&
	prev.author?.id === m.author?.id &&
	Date.parse(m.createdAt) - Date.parse(prev.createdAt) < 5 * 60_000;
