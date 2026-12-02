import { Button, Spinner, useThemeColor } from "heroui-native";
import { type ReactNode, useState } from "react";
import { Modal, Pressable, Text, TextInput, View } from "react-native";
import { Icon } from "@/icons";
import { noOutline, useQ } from "@/workspace/task-bits";

/**
 * The website's confirm dialog (q/confirm.tsx): an icon, the question, what happens, and for the
 * worst ones the name typed out before the button wakes up.
 */
export function ConfirmModal({
	open,
	onOpenChange,
	title,
	body,
	ok,
	danger,
	typeName,
	onConfirm,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	title: string;
	body: ReactNode;
	ok: string;
	danger?: boolean;
	typeName?: string;
	onConfirm: () => Promise<unknown> | unknown;
}) {
	const q = useQ();
	const onAccent = useThemeColor("accent-foreground");
	const [text, setText] = useState("");
	const [busy, setBusy] = useState(false);
	const ready = !typeName || text === typeName;
	const close = () => {
		if (busy) return;
		setText("");
		onOpenChange(false);
	};
	const c = danger ? q.red : q.amber;
	return (
		<Modal
			transparent
			visible={open}
			animationType="fade"
			onRequestClose={close}
		>
			<View className="flex-1 justify-center bg-black/40 px-5">
				<Pressable
					className="absolute inset-0"
					accessibilityLabel="Close"
					onPress={close}
				/>
				<View className="gap-3 rounded-2xl bg-surface p-5">
					<View className="flex-row items-start gap-3">
						<View
							className="size-[34px] items-center justify-center rounded-[9px]"
							style={{ backgroundColor: `${c}22` }}
						>
							<Icon
								name={
									danger
										? "solar:trash-bin-minimalistic-linear"
										: "solar:archive-linear"
								}
								size={17}
								color={c}
							/>
						</View>
						<View className="flex-1 gap-1.5">
							<Text className="mt-1 font-semibold text-[14px] text-foreground">
								{title}
							</Text>
							<Text
								className="font-normal text-sm leading-5"
								style={{ color: q.text2 }}
							>
								{body}
							</Text>
						</View>
					</View>
					{typeName && (
						<View className="gap-1.5">
							<Text className="font-normal text-sm" style={{ color: q.text2 }}>
								Type{" "}
								<Text className="font-semibold text-foreground">
									{typeName}
								</Text>{" "}
								to confirm
							</Text>
							<TextInput
								value={text}
								onChangeText={setText}
								autoCapitalize="none"
								autoCorrect={false}
								style={noOutline}
								className="h-10 rounded-lg border border-border px-3 font-normal text-[14px] text-foreground"
							/>
						</View>
					)}
					<View className="mt-1 flex-row justify-end gap-2">
						<Button variant="outline" onPress={close} isDisabled={busy}>
							<Button.Label>Cancel</Button.Label>
						</Button>
						<Button
							variant={danger ? "danger" : "primary"}
							isDisabled={!ready || busy}
							onPress={async () => {
								setBusy(true);
								try {
									await onConfirm();
									setText("");
									onOpenChange(false);
								} catch {
									// the toast already shows why
								} finally {
									setBusy(false);
								}
							}}
						>
							{busy ? (
								<Spinner color={onAccent} size="sm" />
							) : (
								<Button.Label>{ok}</Button.Label>
							)}
						</Button>
					</View>
				</View>
			</View>
		</Modal>
	);
}
