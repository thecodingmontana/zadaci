import type { ReactNode } from "react";
import { useLabels, useNewLabel } from "#/lib/labels";
import { MultiPick } from "./pick";

/** The labels picker: the workspace's labels to toggle, and "New label" under them. */
export function LabelPick({
	selected,
	onChange,
	children,
}: {
	selected: string[];
	onChange: (next: string[]) => void;
	children: ReactNode;
}) {
	const labels = useLabels();
	const newLabel = useNewLabel();
	const toggle = (id: string) =>
		onChange(
			selected.includes(id)
				? selected.filter((l) => l !== id)
				: [...selected, id],
		);
	return (
		<MultiPick
			search="Filter labels…"
			onToggle={toggle}
			onCreate={{
				label: "New label",
				make: (name) =>
					void newLabel(name).then((l) => {
						if (l && !selected.includes(l.id)) onChange([...selected, l.id]);
					}),
			}}
			items={labels.map((l) => ({
				id: l.id,
				name: l.name,
				icon: (
					<span
						className="pdot"
						style={{ "--c": l.c } as React.CSSProperties}
					/>
				),
				on: selected.includes(l.id),
			}))}
		>
			{children}
		</MultiPick>
	);
}
