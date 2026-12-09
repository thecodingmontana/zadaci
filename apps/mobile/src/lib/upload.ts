import { File } from "expo-file-system";
import { Platform } from "react-native";

/**
 * A picked file as something FormData can carry. Expo's fetch only takes real Blobs (the old
 * `{ uri, name, type }` object fails with "Unsupported FormDataPart implementation"); on the
 * web preview the picker already hands over the browser's own File.
 */
export const uploadable = (picked: { uri: string; file?: Blob }): Blob =>
	Platform.OS === "web" && picked.file ? picked.file : new File(picked.uri);

/** A slot the server signed for one upload (chatUpload, noteCoverUpload). */
export type UploadSlot = {
	url: string;
	apiKey: string;
	timestamp: number;
	signature: string;
	publicId: string;
	folder: string;
};

/** Sends a picked file straight to its signed slot; resolves with where it landed. */
export async function sendToSlot(
	slot: UploadSlot,
	picked: { uri: string; file?: Blob },
) {
	const body = new FormData();
	body.append("file", uploadable(picked));
	body.append("api_key", slot.apiKey);
	body.append("timestamp", String(slot.timestamp));
	body.append("signature", slot.signature);
	body.append("public_id", slot.publicId);
	body.append("folder", slot.folder);
	const res = await fetch(slot.url, { method: "POST", body });
	if (!res.ok) throw new Error("Upload failed");
	return (await res.json()) as { secure_url: string; bytes?: number };
}
