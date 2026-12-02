import { router } from "expo-router";
import { Button, Spinner, useThemeColor } from "heroui-native";
import { useState } from "react";
import { Modal, Pressable, Text, TextInput, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import {
	DELETE_VIEW,
	RENAME_VIEW,
	SAVE_VIEW,
	type SavedView,
} from "@zadaci/shared/graphql/operations";
import { toast } from "@zadaci/shared/lib/toast";
import type { Filter } from "@zadaci/shared/lib/view-engine";
import { Icon } from "@/icons";
import { graphql } from "@/lib/api";
import { ConfirmModal } from "@/settings/confirm";
import { Sheet } from "@/workspace/sheet";
import { noOutline, PickPill, useQ } from "@/workspace/task-bits";

// Saved views, as the website's (components/projects/saved-views.tsx): the current filters kept as
// an extra project tab; a saved view's tab can be renamed or deleted. The website puts these in
// the tab strip; the app puts them in the toolbar of the tab they belong to.

// The project page reads its tabs when it opens: opening it again (in place) shows the change.
const openTab = (projectId: string, tab: string) =>
	router.replace({ pathname: "/p/[id]", params: { id: projectId, tab } });

const LAYOUTS = [
	["list", "List"],
	["board", "Board"],
	["table", "Table"],
] as const;

const field =
	"h-11 rounded-lg border border-border bg-field px-3 font-normal text-[14px] text-foreground";

/** A small sheet over the page: title, a field or two, and its buttons. */
function FormSheet({
	title,
	busy,
	ok,
	disabled,
	onOk,
	onClose,
	children,
}: {
	title: string;
	busy: boolean;
	ok: string;
	disabled: boolean;
	onOk: () => void;
	onClose: () => void;
	children: React.ReactNode;
}) {
	const onAccent = useThemeColor("accent-foreground");
	return (
		<Modal transparent visible animationType="none" onRequestClose={onClose}>
			<GestureHandlerRootView style={{ flex: 1 }}>
				<Sheet
					title={title}
					busy={busy}
					onClose={onClose}
					footer={
						<>
							<Button size="lg" onPress={onOk} isDisabled={disabled || busy}>
								{busy ? (
									<Spinner color={onAccent} />
								) : (
									<Button.Label>{ok}</Button.Label>
								)}
							</Button>
							<Button
								size="lg"
								variant="outline"
								onPress={onClose}
								isDisabled={busy}
							>
								<Button.Label>Cancel</Button.Label>
							</Button>
						</>
					}
				>
					<View className="gap-3 px-4 pb-3">{children}</View>
				</Sheet>
			</GestureHandlerRootView>
		</Modal>
	);
}

/** "Save view": the current filters become a tab on this project. */
export function SaveViewButton({
	slug,
	projectId,
	filters,
}: {
	slug: string;
	projectId: string;
	filters: Filter[];
}) {
	const q = useQ();
	const [open, setOpen] = useState(false);
	const [name, setName] = useState("");
	const [type, setType] = useState("list");
	const [busy, setBusy] = useState(false);
	const nf = filters.filter((f) => f.v.length).length;

	async function submit() {
		const title = name.trim();
		if (!title) return;
		setBusy(true);
		try {
			const { saveView } = await toast.promise(
				graphql(SAVE_VIEW, { slug, projectId, name: title, type, filters }),
				{
					loading: `Saving “${title}”…`,
					success: `Saved view “${title}”`,
					error: "Couldn't save the view",
				},
			);
			setOpen(false);
			openTab(projectId, `v:${saveView.id}`);
		} catch {
			// the toast already shows why
		}
		setBusy(false);
	}

	return (
		<>
			<Pressable
				accessibilityRole="button"
				accessibilityHint="Saves the current filters as a tab"
				onPress={() => {
					setName("");
					setType("list");
					setOpen(true);
				}}
				className="h-9 flex-row items-center gap-1.5 rounded-lg px-2"
			>
				<Icon name="hugeicons:plus-sign" size={13} color={q.text2} />
				<Text className="font-medium text-sm" style={{ color: q.text2 }}>
					Save view
				</Text>
			</Pressable>
			{open && (
				<FormSheet
					title="Save view"
					busy={busy}
					ok="Save view"
					disabled={!name.trim()}
					onOk={submit}
					onClose={() => setOpen(false)}
				>
					<Text className="font-normal text-sm" style={{ color: q.text2 }}>
						Save the current filters as a tab on this project.
					</Text>
					<View className="gap-1.5">
						<Text className="font-medium text-sm text-foreground">
							View name
						</Text>
						<TextInput
							accessibilityLabel="View name"
							placeholder="e.g. Design review queue"
							placeholderTextColor={q.text3}
							value={name}
							onChangeText={setName}
							maxLength={100}
							autoFocus
							style={noOutline}
							className={field}
						/>
					</View>
					<View className="gap-1.5">
						<Text className="font-medium text-sm text-foreground">Layout</Text>
						<PickPill
							label="Layout"
							className="h-11 flex-row items-center justify-between rounded-lg border border-border bg-field px-3"
							pill={
								<>
									<Text className="font-normal text-[14px] text-foreground">
										{LAYOUTS.find(([k]) => k === type)?.[1]}
									</Text>
									<Icon
										name="solar:alt-arrow-down-linear"
										size={14}
										color={q.text2}
									/>
								</>
							}
							items={LAYOUTS.map(([k, n]) => ({
								id: k,
								name: n,
								on: k === type,
							}))}
							onPick={setType}
						/>
					</View>
					{nf ? (
						<Text className="font-normal text-xs" style={{ color: q.text2 }}>
							{nf} filter{nf > 1 ? "s" : ""} will be saved with this view.
						</Text>
					) : (
						<View
							className="flex-row gap-2 rounded-lg p-2.5"
							style={{ backgroundColor: q.surface2 }}
						>
							<Icon name="solar:info-circle-linear" size={14} color={q.text2} />
							<Text
								className="flex-1 font-normal text-xs leading-4"
								style={{ color: q.text2 }}
							>
								No filters are active — the view will show all tasks. You can
								add filters after saving.
							</Text>
						</View>
					)}
				</FormSheet>
			)}
		</>
	);
}

/** A saved view's own menu (the website's right-click on its tab): Rename and Delete. */
export function SavedViewMenu({
	slug,
	projectId,
	view,
}: {
	slug: string;
	projectId: string;
	view: SavedView;
}) {
	const q = useQ();
	const [renaming, setRenaming] = useState(false);
	const [deleting, setDeleting] = useState(false);
	const [name, setName] = useState(view.name);
	const [busy, setBusy] = useState(false);

	async function rename() {
		const title = name.trim();
		if (!title) return;
		setBusy(true);
		try {
			await toast.promise(
				graphql(RENAME_VIEW, { slug, id: view.id, name: title }),
				{
					loading: "Renaming view…",
					success: `Renamed to “${title}”`,
					error: "Couldn't rename the view",
				},
			);
			setRenaming(false);
			openTab(projectId, `v:${view.id}`);
		} catch {
			// the toast already shows why
		}
		setBusy(false);
	}

	return (
		<>
			<PickPill
				label="View options"
				width={200}
				className="h-9 w-9 items-center justify-center rounded-lg"
				pill={<Icon name="solar:menu-dots-bold" size={16} color={q.text2} />}
				items={[
					{
						id: "rename",
						name: "Rename view",
						icon: <Icon name="solar:pen-linear" size={15} color={q.text2} />,
					},
					{
						id: "delete",
						name: "Delete view",
						icon: (
							<Icon
								name="solar:trash-bin-minimalistic-linear"
								size={15}
								color={q.red}
							/>
						),
					},
				]}
				onPick={(id) => {
					if (id === "rename") {
						setName(view.name);
						setRenaming(true);
					} else setDeleting(true);
				}}
			/>
			{renaming && (
				<FormSheet
					title="Rename view"
					busy={busy}
					ok="Save"
					disabled={!name.trim()}
					onOk={rename}
					onClose={() => setRenaming(false)}
				>
					<View className="gap-1.5">
						<Text className="font-medium text-sm text-foreground">
							View name
						</Text>
						<TextInput
							accessibilityLabel="View name"
							value={name}
							onChangeText={setName}
							maxLength={100}
							autoFocus
							style={noOutline}
							className={field}
						/>
					</View>
				</FormSheet>
			)}
			<ConfirmModal
				open={deleting}
				onOpenChange={setDeleting}
				title={`Delete “${view.name}”?`}
				body="The tab goes away; no tasks are changed."
				ok="Delete view"
				danger
				onConfirm={async () => {
					await toast.promise(graphql(DELETE_VIEW, { slug, id: view.id }), {
						loading: `Deleting “${view.name}”…`,
						success: `Deleted “${view.name}”`,
						error: "Couldn't delete the view",
					});
					openTab(projectId, "board");
				}}
			/>
		</>
	);
}
