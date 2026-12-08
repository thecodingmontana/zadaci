import * as DocumentPicker from "expo-document-picker";
import * as WebBrowser from "expo-web-browser";
import { Button, Skeleton, Spinner, useThemeColor } from "heroui-native";
import { useEffect, useState } from "react";
import {
	Image,
	Pressable,
	ScrollView,
	Text,
	TextInput,
	View,
} from "react-native";
import {
	NOTE_COVER_UPLOAD,
	UNSPLASH,
	UNSPLASH_ENABLED,
	UNSPLASH_PICKED,
	type UnsplashPhoto,
} from "@zadaci/shared/graphql/note-operations";
import { maxUpload } from "@zadaci/shared/lib/files";
import { COVER_GALLERY, isCoverLink } from "@zadaci/shared/lib/note-covers";
import { toast } from "@zadaci/shared/lib/toast";
import { Icon } from "@/icons";
import { graphql } from "@/lib/api";
import { useQuery } from "@/lib/query";
import { uploadable } from "@/lib/upload";
import { Segments } from "@/workspace/parts";
import { Sheet } from "@/workspace/sheet";
import { noOutline, useQ } from "@/workspace/task-bits";

// A page's cover, as the website's CoverPicker (components/notes/note-cover.tsx and
// image-picker.tsx): its colours and gradients, an uploaded image, a link, or an Unsplash photo.

type Tab = "gallery" | "upload" | "link" | "unsplash";

export function CoverSheet({
	slug,
	noteId,
	hasCover,
	onPick,
	onClose,
}: {
	slug: string;
	noteId: string;
	hasCover: boolean;
	/** a cover ("gallery:<key>" or an image's https address), or null to remove it */
	onPick: (cover: string | null) => void;
	onClose: () => void;
}) {
	// the Unsplash tab only shows when the server has a key for it
	const unsplash = !!useQuery(UNSPLASH_ENABLED, {}).data?.unsplashEnabled;
	const [tab, setTab] = useState<Tab>("gallery");
	const [busy, setBusy] = useState(false);
	const tabs: { key: Tab; label: string }[] = [
		{ key: "gallery", label: "Gallery" },
		{ key: "upload", label: "Upload" },
		{ key: "link", label: "Link" },
		...(unsplash ? [{ key: "unsplash" as const, label: "Unsplash" }] : []),
	];

	return (
		<Sheet
			title="Cover"
			busy={busy}
			onClose={onClose}
			footer={
				hasCover && (
					<Button
						variant="secondary"
						isDisabled={busy}
						onPress={() => onPick(null)}
					>
						<Button.Label>Remove cover</Button.Label>
					</Button>
				)
			}
		>
			<View className="px-4 pb-3">
				<Segments value={tab} onChange={setTab} items={tabs} />
			</View>
			{tab === "gallery" && <Gallery onPick={onPick} />}
			{tab === "upload" && (
				<Upload
					slug={slug}
					noteId={noteId}
					busy={busy}
					setBusy={setBusy}
					onPick={onPick}
				/>
			)}
			{tab === "link" && <Link onPick={onPick} />}
			{tab === "unsplash" && <Unsplash onPick={onPick} />}
		</Sheet>
	);
}

function Gallery({ onPick }: { onPick: (cover: string) => void }) {
	return (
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
	);
}

/** An image from the phone, into the page's upload folder (a slot the server signs). */
function Upload({
	slug,
	noteId,
	busy,
	setBusy,
	onPick,
}: {
	slug: string;
	noteId: string;
	busy: boolean;
	setBusy: (busy: boolean) => void;
	onPick: (cover: string) => void;
}) {
	const q = useQ();
	const choose = async () => {
		const picked = await DocumentPicker.getDocumentAsync({
			type: ["image/png", "image/jpeg", "image/webp", "image/gif"],
			copyToCacheDirectory: true,
		});
		const file = picked.canceled ? null : picked.assets[0];
		if (!file) return;
		const type = file.mimeType ?? "";
		if (!type.startsWith("image/")) return toast.error("Pick an image file");
		const max = maxUpload(type);
		if ((file.size ?? 0) > max)
			return toast.error(
				`${file.name} is over ${max / 1024 / 1024} MB, the limit for images`,
			);
		setBusy(true);
		try {
			const { noteCoverUpload: slot } = await graphql(NOTE_COVER_UPLOAD, {
				slug,
				id: noteId,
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
			const sent = (await res.json()) as { secure_url: string };
			onPick(sent.secure_url);
		} catch (e) {
			toast.error("Couldn't upload the image", {
				desc: (e as Error).message,
			});
		} finally {
			setBusy(false);
		}
	};
	return (
		<View className="px-4 pb-2">
			<Pressable
				accessibilityRole="button"
				disabled={busy}
				onPress={() => void choose()}
				className="items-center gap-1.5 rounded-2xl border border-dashed border-border px-4 py-7"
			>
				{busy ? (
					<Spinner size="sm" />
				) : (
					<Icon name="solar:gallery-add-linear" size={24} color={q.text3} />
				)}
				<Text className="font-semibold text-sm text-foreground">
					{busy ? "Uploading…" : "Choose an image"}
				</Text>
				<Text className="font-normal text-xs text-muted">
					PNG, JPG, GIF or WebP, up to 5 MB
				</Text>
			</Pressable>
		</View>
	);
}

function Link({ onPick }: { onPick: (cover: string) => void }) {
	const q = useQ();
	const [link, setLink] = useState("");
	const use = () => {
		const url = link.trim();
		if (!isCoverLink(url))
			return toast.error("Paste an https link to an image");
		onPick(url);
	};
	return (
		<View className="gap-2.5 px-4 pb-2">
			<TextInput
				accessibilityLabel="Image link"
				value={link}
				onChangeText={setLink}
				placeholder="Paste an image link…"
				placeholderTextColor={q.text3}
				keyboardType="url"
				autoCapitalize="none"
				autoCorrect={false}
				autoFocus
				onSubmitEditing={use}
				style={noOutline}
				className="h-11 rounded-xl border border-border bg-field px-3 font-normal text-[15px] text-foreground"
			/>
			<Text className="font-normal text-xs text-muted">
				Works with any https image on the web.
			</Text>
			<Button size="sm" isDisabled={!link.trim()} onPress={use}>
				<Button.Label>Use image</Button.Label>
			</Button>
		</View>
	);
}

function Unsplash({ onPick }: { onPick: (cover: string) => void }) {
	const q = useQ();
	const accent = useThemeColor("accent");
	const [text, setText] = useState("");
	const [query, setQuery] = useState("");
	const [page, setPage] = useState(1);
	// search a moment after typing stops, not on every key
	useEffect(() => {
		const id = setTimeout(() => {
			setQuery(text.trim());
			setPage(1);
		}, 400);
		return () => clearTimeout(id);
	}, [text]);
	const result = useQuery(UNSPLASH, { query, page });
	const photos = result.data?.unsplash.photos;
	const pick = (p: UnsplashPhoto) => {
		// Unsplash counts a download whenever a photo is used
		graphql(UNSPLASH_PICKED, { downloadLocation: p.downloadLocation }).catch(
			() => {},
		);
		onPick(p.url);
	};
	return (
		<View className="gap-2.5 px-4 pb-2">
			<View className="h-10 flex-row items-center gap-2 rounded-xl border border-border bg-field px-3">
				<Icon name="solar:magnifer-linear" size={16} color={q.text3} />
				<TextInput
					accessibilityLabel="Search Unsplash"
					placeholder="Search Unsplash for photos…"
					placeholderTextColor={q.text3}
					value={text}
					onChangeText={setText}
					autoCorrect={false}
					style={noOutline}
					className="flex-1 font-normal text-[15px] text-foreground"
				/>
			</View>
			{result.error && !photos && (
				<Text className="text-xs text-muted">{result.error}</Text>
			)}
			<ScrollView style={{ maxHeight: 320 }}>
				<View className="flex-row flex-wrap gap-2">
					{photos
						? photos.map((p) => (
								<View key={p.id} className="gap-1" style={{ width: "48.5%" }}>
									<Pressable
										accessibilityRole="button"
										accessibilityLabel={p.alt ?? `Photo by ${p.author}`}
										onPress={() => pick(p)}
									>
										<Image
											source={{ uri: p.thumb }}
											className="h-24 w-full rounded-xl bg-default"
										/>
									</Pressable>
									<Text
										numberOfLines={1}
										className="text-[11px] text-muted"
										onPress={() =>
											void WebBrowser.openBrowserAsync(p.authorUrl).catch(
												() => {},
											)
										}
									>
										{p.author}
									</Text>
								</View>
							))
						: Array.from({ length: 6 }, (_, i) => (
								// oxlint-disable-next-line react/no-array-index-key -- fixed placeholders
								<View key={i} style={{ width: "48.5%" }}>
									<Skeleton className="h-24 w-full rounded-xl" />
								</View>
							))}
				</View>
				{photos && query && !photos.length && (
					<Text className="py-4 text-center text-sm text-muted">
						No photos found
					</Text>
				)}
			</ScrollView>
			<View className="flex-row items-center justify-between">
				<Text
					className="text-xs text-muted"
					onPress={() =>
						void WebBrowser.openBrowserAsync(
							"https://unsplash.com/?utm_source=zadaci&utm_medium=referral",
						).catch(() => {})
					}
				>
					Photos from <Text style={{ color: accent }}>Unsplash</Text>
				</Text>
				<View className="flex-row gap-1">
					<Button
						size="sm"
						variant="ghost"
						isDisabled={page <= 1}
						onPress={() => setPage((n) => n - 1)}
					>
						<Button.Label>Previous</Button.Label>
					</Button>
					<Button
						size="sm"
						variant="ghost"
						isDisabled={page >= (result.data?.unsplash.totalPages ?? 1)}
						onPress={() => setPage((n) => n + 1)}
					>
						<Button.Label>Next</Button.Label>
					</Button>
				</View>
			</View>
		</View>
	);
}
