import { router } from "expo-router";
import { CREATE_NOTE, NOTES } from "@zadaci/shared/graphql/note-operations";
import { toast } from "@zadaci/shared/lib/toast";
import { graphql } from "@/lib/api";
import { useQuery } from "@/lib/query";

export const noteTitle = (n: { title: string }) => n.title || "Untitled";

/** Add a page (inside another, or at the top) and open it. */
export function useCreateNote(slug: string | null | undefined) {
	const notes = useQuery(NOTES, slug ? { slug } : null);
	return async (parentId: string | null = null) => {
		if (!slug) return;
		try {
			const { createNote } = await graphql(CREATE_NOTE, {
				slug,
				input: { parentId },
			});
			void notes.reload();
			router.push(`/notes/${createNote.id}`);
		} catch (e) {
			toast.error("Couldn't add the page", { desc: (e as Error).message });
		}
	};
}
