import { useMutation, useQuery } from "@apollo/client/react";
import { useParams } from "@tanstack/react-router";
import { CREATE_LABEL, LABELS_QUERY } from "@zadaci/shared/graphql/operations";
import { LABELS, type Label } from "@zadaci/shared/lib/tasks";
import { toast } from "@zadaci/shared/lib/toast";

const useSlug = () =>
	(useParams({ strict: false }) as { slug?: string }).slug ?? "";

/** The workspace's labels: the built-in ones, then those it added. */
export function useLabels(): readonly Label[] {
	const slug = useSlug();
	const { data } = useQuery(LABELS_QUERY, {
		variables: { slug },
		skip: !slug,
	});
	return data?.workspace?.labels ?? LABELS;
}

/** One label by id, built-in or the workspace's own. */
export function useLabel(id: string) {
	return useLabels().find((l) => l.id === id);
}

/** Adds a label to the workspace (or finds the one with that name), for a picker's "New label". */
export function useNewLabel() {
	const slug = useSlug();
	const [create] = useMutation(CREATE_LABEL, { refetchQueries: ["Labels"] });
	return async (name: string): Promise<Label | null> => {
		const res = await create({ variables: { slug, name: name.trim() } }).catch(
			(error: Error) => {
				toast.error("Couldn't add the label", { desc: error.message });
				return null;
			},
		);
		return res?.data?.createLabel ?? null;
	};
}
