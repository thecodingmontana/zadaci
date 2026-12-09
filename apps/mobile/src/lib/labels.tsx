import { CREATE_LABEL, LABELS_QUERY } from "@zadaci/shared/graphql/operations";
import { LABELS, type Label } from "@zadaci/shared/lib/tasks";
import { toast } from "@zadaci/shared/lib/toast";
import { graphql } from "./api";
import { View } from "react-native";
import { labelColor, useQ } from "@/workspace/task-bits";
import { useSharedQuery } from "./query";
import { useWorkspace } from "./workspaces";

/** The workspace's labels (the website's useLabels): the built-in ones, then those it added. */
export function useLabels(): readonly Label[] {
	const slug = useWorkspace();
	const { data } = useSharedQuery(LABELS_QUERY, slug ? { slug } : null);
	return data?.workspace?.labels ?? LABELS;
}

/** One label by id, built-in or the workspace's own. */
export const useLabel = (id: string) => useLabels().find((l) => l.id === id);

/** Adds a label to the workspace (or finds the one with that name), for a picker's "New label". */
export function useNewLabel() {
	const slug = useWorkspace();
	const { reload } = useSharedQuery(LABELS_QUERY, slug ? { slug } : null);
	return async (name: string): Promise<Label | null> => {
		if (!slug) return null;
		try {
			const { createLabel } = await graphql(CREATE_LABEL, {
				slug,
				name: name.trim(),
			});
			void reload();
			return createLabel;
		} catch (e) {
			toast.error("Couldn't add the label", { desc: (e as Error).message });
			return null;
		}
	};
}

/**
 * A label picker's list for PickPill (the website's LabelPick): each label with its colour, ticked
 * when chosen, and a "New label" row that adds one to the workspace and picks it.
 */
export function useLabelPick(
	selected: readonly string[],
	onChange: (ids: string[]) => void,
) {
	const q = useQ();
	const labels = useLabels();
	const newLabel = useNewLabel();
	const toggle = (id: string) =>
		onChange(
			selected.includes(id)
				? selected.filter((l) => l !== id)
				: [...selected, id],
		);
	return {
		items: labels.map((l) => ({
			id: l.id,
			name: l.name,
			icon: (
				<View
					className="size-2 rounded-full"
					style={{ backgroundColor: labelColor(q, l.c) }}
				/>
			),
			on: selected.includes(l.id),
		})),
		onPick: toggle,
		onCreate: {
			label: "New label",
			make: (name: string) =>
				void newLabel(name).then((l) => {
					if (l && !selected.includes(l.id)) onChange([...selected, l.id]);
				}),
		},
	};
}
