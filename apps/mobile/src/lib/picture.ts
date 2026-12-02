import * as DocumentPicker from "expo-document-picker";
import { authClient } from "./auth";
import { SITE_URL } from "./config";

// Profile and workspace pictures, as the website's settings/picture.tsx: pick an image, the
// server shrinks it to a 512px WebP and answers with its address.
const MAX_PICTURE = 5 * 1024 * 1024;

/** Asks for an image; resolves with its address once uploaded, or null when none was picked. */
export async function pickAndUploadPicture(
	kind: "avatar" | "workspace",
	slug?: string,
): Promise<string | null> {
	const picked = await DocumentPicker.getDocumentAsync({
		type: ["image/png", "image/jpeg", "image/webp", "image/gif"],
		copyToCacheDirectory: true,
	});
	const file = picked.canceled ? null : picked.assets[0];
	if (!file) return null;
	if (!(file.mimeType ?? "").startsWith("image/"))
		throw new Error("Choose an image file");
	if ((file.size ?? 0) > MAX_PICTURE)
		throw new Error("Images must be 5 MB or smaller");
	const form = new FormData();
	form.append("file", {
		uri: file.uri,
		name: file.name,
		type: file.mimeType,
	} as unknown as Blob);
	form.append("kind", kind);
	if (slug) form.append("slug", slug);
	const res = await fetch(`${SITE_URL}/api/upload/image`, {
		method: "POST",
		headers: { cookie: await authClient.getCookie() },
		credentials: "omit",
		body: form,
	});
	const body = (await res.json().catch(() => ({}))) as {
		url?: string;
		error?: string;
	};
	if (!res.ok || !body.url) throw new Error(body.error ?? "Upload failed");
	return body.url;
}
