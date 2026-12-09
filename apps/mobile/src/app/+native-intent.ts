// Text or a link shared into Zadaci from another app (Android's share sheet) opens app/share.tsx.
export function redirectSystemPath({
	path,
}: {
	path: string;
	initial: boolean;
}) {
	try {
		return new URL(path).hostname === "expo-sharing" ? "/share" : path;
	} catch {
		return path;
	}
}
