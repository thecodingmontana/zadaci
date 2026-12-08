import { Button } from "heroui-native";
import { Pressable, Text, View } from "react-native";
import { COVER_GALLERY } from "@zadaci/shared/lib/note-covers";
import { Sheet } from "@/workspace/sheet";

// A page's cover, from the website's gallery of colours and gradients (its CoverPicker's first
// tab). shortcut: no uploads, links or Unsplash photos yet; add them with the note uploads.

export function CoverSheet({
	hasCover,
	onPick,
	onClose,
}: {
	hasCover: boolean;
	/** a cover ("gallery:<key>"), or null to remove it */
	onPick: (cover: string | null) => void;
	onClose: () => void;
}) {
	return (
		<Sheet
			title="Cover"
			onClose={onClose}
			footer={
				hasCover && (
					<Button variant="secondary" onPress={() => onPick(null)}>
						<Button.Label>Remove cover</Button.Label>
					</Button>
				)
			}
		>
			<View className="gap-2.5 px-4 pb-2">
				<Text className="font-medium text-[13px] text-muted">
					Colour & gradient
				</Text>
				<View className="flex-row flex-wrap gap-2.5">
					{Object.entries(COVER_GALLERY).map(([key, bg]) => (
						<Pressable
							key={key}
							accessibilityRole="button"
							accessibilityLabel={`${key} cover`}
							onPress={() => onPick(`gallery:${key}`)}
							className="h-14 rounded-xl"
							style={{
								width: "30.5%",
								...(bg.includes("gradient")
									? { backgroundImage: bg }
									: { backgroundColor: bg }),
							}}
						/>
					))}
				</View>
			</View>
		</Sheet>
	);
}
