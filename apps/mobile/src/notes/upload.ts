import type { DocumentPickerAsset } from "expo-document-picker";
import { NOTE_COVER_UPLOAD } from "@zadaci/shared/graphql/note-operations";
import { maxUpload } from "@zadaci/shared/lib/files";
import { graphql } from "@/lib/api";
import { uploadable } from "@/lib/upload";

// A file from the phone into a page's folder, as the website's uploadToNote
// (components/notes/note-upload.ts): the server signs a slot, the file goes straight to it.

const MB = 1024 * 1024;

/** Uploads the file and returns its https address. */
export async function uploadToNote(
	slug: string,
	noteId: string,
	file: DocumentPickerAsset,
) {
	const type = file.mimeType ?? "";
	const max = maxUpload(type);
	if ((file.size ?? 0) > max)
		throw new Error(
			`${file.name} is over ${max / MB} MB, the limit for this kind of file`,
		);
	const { noteCoverUpload: slot } = await graphql(NOTE_COVER_UPLOAD, {
		slug,
		id: noteId,
		file: !type.startsWith("image/"),
	});
	const body = new FormData();
	body.append("file", uploadable(file));
	body.append("api_key", slot.apiKey);
	body.append("timestamp", String(slot.timestamp));
	body.append("signature", slot.signature);
	body.append("public_id", slot.publicId);
	body.append("folder", slot.folder);
	const res = await fetch(slot.url, { method: "POST", body });
	if (!res.ok) throw new Error("Upload failed");
	return ((await res.json()) as { secure_url: string }).secure_url;
}
