import { File } from "expo-file-system";
import { Platform } from "react-native";

/**
 * A picked file as something FormData can carry. Expo's fetch only takes real Blobs (the old
 * `{ uri, name, type }` object fails with "Unsupported FormDataPart implementation"); on the
 * web preview the picker already hands over the browser's own File.
 */
export const uploadable = (picked: { uri: string; file?: Blob }): Blob =>
	Platform.OS === "web" && picked.file ? picked.file : new File(picked.uri);
