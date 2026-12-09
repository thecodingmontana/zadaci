import { Image, Modal, Pressable, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon } from "@/icons";

/** An image full screen over everything (the website's image lightbox); `url` null is closed. */
export function ImageViewer({
	url,
	name,
	onClose,
}: {
	url: string | null;
	name: string;
	onClose: () => void;
}) {
	const insets = useSafeAreaInsets();
	const win = useWindowDimensions();
	return (
		<Modal
			visible={!!url}
			transparent
			animationType="fade"
			statusBarTranslucent
			onRequestClose={onClose}
		>
			<Pressable
				accessibilityLabel="Close"
				onPress={onClose}
				className="flex-1 items-center justify-center bg-black"
			>
				{url && (
					<Image
						source={{ uri: url }}
						accessibilityLabel={name}
						style={{ width: win.width, height: win.height }}
						resizeMode="contain"
					/>
				)}
			</Pressable>
			<Pressable
				accessibilityRole="button"
				accessibilityLabel="Close"
				onPress={onClose}
				hitSlop={12}
				className="absolute right-4 size-10 items-center justify-center rounded-full bg-black/60"
				style={{ top: insets.top + 8 }}
			>
				<Icon name="solar:close-linear" size={22} color="#ffffff" />
			</Pressable>
		</Modal>
	);
}
