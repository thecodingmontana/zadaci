import { Directory, File, Paths } from "expo-file-system";
import { Platform } from "react-native";
import {
	ADD_ATTACHMENT,
	ATTACHMENT_UPLOAD,
} from "@zadaci/shared/graphql/operations";
import { CHAT_UPLOAD } from "@zadaci/shared/graphql/chat-operations";
import { maxUpload } from "@zadaci/shared/lib/files";
import { graphql, OFFLINE } from "./api";
import { preparers, queueOp } from "./outbox";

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
	const res = await fetch(slot.url, { method: "POST", body }).catch(() => {
		throw new Error(OFFLINE);
	});
	if (!res.ok) throw new Error("Upload failed");
	return (await res.json()) as { secure_url: string; bytes?: number };
}

/** A file picked on the phone, as the pickers hand it over. */
export type Picked = {
	uri: string;
	name: string;
	mimeType?: string | null;
	size?: number | null;
	file?: Blob;
};

/**
 * A copy of a picked file that outlives the picker's cache, for a change kept offline; deleted
 * once it's uploaded. The web preview's files live in the browser, so they aren't kept there.
 */
export function keepFile(uri: string, name: string) {
	if (Platform.OS === "web") throw new Error(OFFLINE);
	const dir = new Directory(Paths.document, "outbox");
	if (!dir.exists) dir.create({ intermediates: true });
	const copy = new File(dir, `${Date.now()}-${name.replace(/[^\w.-]/g, "_")}`);
	new File(uri).copy(copy);
	return copy.uri;
}
const dropKept = (uri: string) => {
	if (!uri.includes("/outbox/")) return;
	try {
		new File(uri).delete();
	} catch {
		// already gone
	}
};

type AttachVars = {
	slug: string;
	taskId: string;
	name: string;
	url: string;
	mime: string | null;
	size: number;
};

/** Uploads a file kept on the phone into its task's folder: the vars then point at the upload. */
async function sendTaskFile(
	v: AttachVars,
	picked: { uri: string; file?: Blob },
) {
	const { attachmentUpload: slot } = await graphql(ATTACHMENT_UPLOAD, {
		slug: v.slug,
		taskId: v.taskId,
	});
	const sent = await sendToSlot(slot, picked);
	return { ...v, url: sent.secure_url, size: sent.bytes ?? v.size };
}
// a file attached offline: uploaded first when the outbox sends it, then attached as usual
preparers.set("task-file", {
	before: (vars) =>
		sendTaskFile(vars as AttachVars, { uri: (vars as AttachVars).url }),
	after: (vars) => dropKept((vars as AttachVars).url),
});

/** Files picked for a chat message, by their address: the web preview's picker hands over Blobs. */
export const pickedFiles = new Map<string, { uri: string; file?: Blob }>();
type ChatFile = { url: string; type: string; size: number };

/** A message's files, each one still on the phone uploaded first (as the website's outbox). */
export function uploadChatFiles<A extends ChatFile>(
	slug: string,
	channelId: string,
	files: A[],
) {
	return Promise.all(
		files.map(async (a) => {
			if (/^https?:/.test(a.url)) return a;
			const { chatUpload: slot } = await graphql(CHAT_UPLOAD, {
				slug,
				channelId,
				file: !a.type.startsWith("image/"),
			});
			const res = await sendToSlot(
				slot,
				pickedFiles.get(a.url) ?? { uri: a.url },
			);
			return { ...a, url: res.secure_url, size: res.bytes ?? a.size };
		}),
	);
}
type ChatVars = { slug: string; channelId: string; attachments: ChatFile[] };
// a message sent offline with files: they go up first, then the message
preparers.set("chat-files", {
	before: async (vars) => {
		const v = vars as ChatVars;
		return {
			...v,
			attachments: await uploadChatFiles(v.slug, v.channelId, v.attachments),
		};
	},
	after: (vars) => {
		for (const a of (vars as ChatVars).attachments) dropKept(a.url);
	},
});

/**
 * Attaches a picked file to a task. With no connection it's copied, kept and sent later
 * ("queued"); the server refusing it still throws.
 */
export async function attachToTask(
	owner: string | null,
	slug: string,
	taskId: string,
	file: Picked,
): Promise<"sent" | "queued"> {
	const max = maxUpload(file.mimeType ?? "");
	if ((file.size ?? 0) > max)
		throw new Error(
			`${file.name} is over ${max / 1024 / 1024} MB, the limit for this kind of file`,
		);
	const vars: AttachVars = {
		slug,
		taskId,
		name: file.name,
		url: file.uri,
		mime: file.mimeType ?? null,
		size: file.size ?? 0,
	};
	try {
		await graphql(ADD_ATTACHMENT, await sendTaskFile(vars, file));
		return "sent";
	} catch (error) {
		if (!owner || (error as Error).message !== OFFLINE) throw error;
	}
	await queueOp(
		owner,
		{
			query: ADD_ATTACHMENT.loc?.source.body ?? "",
			variables: { ...vars, url: keepFile(file.uri, file.name) },
		},
		{ prepare: "task-file" },
	);
	return "queued";
}
