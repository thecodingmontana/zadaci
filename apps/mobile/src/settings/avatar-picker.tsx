import { Button, Spinner } from "heroui-native";
import { useEffect, useState } from "react";
import { Modal, Pressable, Text, View } from "react-native";
import { SvgUri } from "react-native-svg";
import { randomAvatars } from "@zadaci/shared/lib/dicebear";
import { Icon } from "@/icons";
import { Sheet } from "@/workspace/sheet";
import { useQ } from "@/workspace/task-bits";

/** "Choose an avatar": generated avatars in different styles, shuffled for more (the website's). */
export function AvatarPickerSheet({
	onPick,
	onClose,
}: {
	onPick: (url: string) => Promise<void>;
	onClose: () => void;
}) {
	const q = useQ();
	const [options, setOptions] = useState<{ style: string; url: string }[]>([]);
	const [saving, setSaving] = useState<string | null>(null);
	useEffect(() => setOptions(randomAvatars(12)), []);
	return (
		<Modal transparent visible animationType="none" onRequestClose={onClose}>
			<Sheet
				title="Choose an avatar"
				busy={!!saving}
				onClose={onClose}
				footer={
					<View className="flex-row gap-2">
						<Button
							variant="ghost"
							onPress={() => setOptions(randomAvatars(12))}
							className="flex-1"
						>
							<Icon name="solar:shuffle-linear" size={14} />
							<Button.Label>Shuffle</Button.Label>
						</Button>
						<Button variant="outline" onPress={onClose} className="flex-1">
							<Button.Label>Cancel</Button.Label>
						</Button>
					</View>
				}
			>
				<Text
					className="px-4 pb-3 font-normal text-sm"
					style={{ color: q.text2 }}
				>
					Random avatars in different styles. Shuffle for more.
				</Text>
				<View className="flex-row flex-wrap gap-2.5 px-4 pb-4">
					{options.map((o) => (
						<Pressable
							key={o.url}
							accessibilityRole="button"
							accessibilityLabel={`${o.style} avatar`}
							disabled={!!saving}
							onPress={async () => {
								setSaving(o.url);
								try {
									await onPick(o.url);
								} finally {
									setSaving(null);
								}
							}}
							className="items-center justify-center overflow-hidden rounded-xl border border-border"
							style={{
								width: "22.5%",
								aspectRatio: 1,
								backgroundColor: q.surface2,
							}}
						>
							{saving === o.url ? (
								<Spinner size="sm" />
							) : (
								<SvgUri uri={o.url} width={56} height={56} />
							)}
						</Pressable>
					))}
				</View>
			</Sheet>
		</Modal>
	);
}
