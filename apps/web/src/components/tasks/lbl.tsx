import { useLabel } from "#/lib/labels";
import { LabelChip } from "./bits";

/** A task's label by id: built-in or the workspace's own (looked up through Apollo). */
export function Lbl({ id }: { id: string }) {
	const l = useLabel(id);
	return l ? <LabelChip l={l} /> : null;
}
