import { format } from "date-fns";
import { Button, useThemeColor } from "heroui-native";
import { useEffect, useSyncExternalStore } from "react";
import {
	AppState,
	Modal,
	Pressable,
	ScrollView,
	Text,
	View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle } from "react-native-svg";
import { toast } from "@zadaci/shared/lib/toast";
import { Icon, type IconName } from "@/icons";
import {
	checkForUpdate,
	clearOldDownloads,
	type Download,
	downloaded,
	installUpdate,
	putOff,
	startDownload,
	updateStore,
	wasPutOff,
} from "@/lib/update";

// The app updates itself, as Misri does: a newer APK on GitHub Releases opens this page (once per
// version), downloads inside the app and hands it to Android's installer.

const EVERY = 6 * 60 * 60 * 1000;
// survives the page remounting on sign-in or navigation
let lastCheck = 0;

const SECTIONS: { kind: "new" | "fix"; title: string; icon: IconName }[] = [
	{ kind: "new", title: "What's new", icon: "solar:stars-linear" },
	{ kind: "fix", title: "Bug fixes", icon: "solar:bug-linear" },
];

const megabytes = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;

/** Asks GitHub now; opens the page when there's a newer app. `manual`: you asked, so you're told. */
export async function runUpdateCheck(manual = false) {
	lastCheck = Date.now();
	try {
		const found = await checkForUpdate();
		if (!found) {
			clearOldDownloads();
			updateStore.set({ update: null, open: false });
			if (manual) toast.success("You're on the latest version");
			return;
		}
		// the page opens by itself once per version; the update button keeps it after
		const opens = manual || !(await wasPutOff(found.tag));
		updateStore.set({
			update: found,
			open: opens,
			// downloaded before the app was closed: ready to install
			...(downloaded(found) ? { download: { status: "ready" } } : {}),
		});
	} catch (error) {
		if (manual)
			toast.error("Couldn't check for updates", {
				desc: (error as Error).message,
			});
	}
}

/**
 * Offers a newer app as soon as one is released: checked when the app opens and when it comes back
 * to the front (at most every few hours). A whole page: what's new scrolls, Update now stays at the
 * bottom.
 */
export function UpdatePrompt() {
	const insets = useSafeAreaInsets();
	const accent = useThemeColor("accent");
	const muted = useThemeColor("muted");
	const { update, open, download } = useUpdate();

	useEffect(() => {
		const check = () => {
			if (Date.now() - lastCheck >= EVERY) void runUpdateCheck();
		};
		check();
		const sub = AppState.addEventListener("change", (s) => {
			if (s === "active") check();
		});
		return () => sub.remove();
	}, []);

	if (!update || !open) return null;
	const busy = download.status === "downloading" || download.status === "ready";
	// while downloading, closing just minimises: the update button shows the progress
	const later = () => {
		if (!busy) void putOff(update.tag);
		updateStore.set({ open: false });
	};
	const facts = [
		`Version ${update.version}`,
		// versions skipped: one install brings them all
		...(update.releases > 1 ? [`${update.releases} updates in one`] : []),
		megabytes(update.size),
		...(update.date ? [format(new Date(update.date), "MMM d, yyyy")] : []),
	];
	return (
		<Modal animationType="slide" onRequestClose={later}>
			<View className="flex-1 bg-background" style={{ paddingTop: insets.top }}>
				<View className="flex-row justify-end px-3 py-2">
					<Pressable
						accessibilityRole="button"
						accessibilityLabel="Close"
						onPress={later}
						className="size-10 items-center justify-center"
					>
						<Icon name="close" size={20} color={muted} />
					</Pressable>
				</View>
				<ScrollView contentContainerClassName="gap-6 px-5 pb-6">
					<View className="items-center gap-3">
						<View
							className="size-[72px] items-center justify-center rounded-3xl"
							style={{ backgroundColor: `${accent}1f` }}
						>
							<Icon name="solar:smartphone-linear" size={34} color={accent} />
						</View>
						<Text
							className="text-center font-display text-[30px] leading-[34px] text-foreground"
							style={{ letterSpacing: -1 }}
						>
							A new Zadaci{"\n"}
							<Text className="text-accent">is ready.</Text>
						</Text>
						<Text className="text-center font-medium text-sm text-muted">
							{facts.join(" · ")}
						</Text>
					</View>
					{SECTIONS.map(({ kind, title, icon }) => {
						const notes = update.notes.filter((n) => n.kind === kind);
						if (!notes.length) return null;
						return (
							<View key={kind} className="gap-3">
								<View className="flex-row items-center gap-2">
									<View
										className="size-8 items-center justify-center rounded-lg"
										style={{ backgroundColor: `${accent}1f` }}
									>
										<Icon name={icon} size={16} color={accent} />
									</View>
									<Text className="font-semibold text-xs uppercase tracking-[1.5px] text-muted">
										{title}
									</Text>
								</View>
								<View className="gap-3 rounded-2xl border border-border bg-surface p-4">
									{notes.map((note) => (
										<View key={note.text} className="flex-row gap-3">
											<View className="mt-2 size-1.5 rounded-full bg-accent" />
											<Text className="flex-1 font-normal text-base text-foreground">
												{note.text}
											</Text>
										</View>
									))}
								</View>
							</View>
						);
					})}
					<Text className="text-center font-normal text-xs text-muted">
						It downloads here and installs over this one; your account and
						settings stay. The first time, Android asks you to allow Zadaci to
						install updates.
					</Text>
				</ScrollView>
				<View
					className="gap-2 border-t border-border bg-background px-5 pt-3"
					style={{ paddingBottom: insets.bottom + 12 }}
				>
					<Actions download={download} size={update.size} later={later} />
				</View>
			</View>
		</Modal>
	);
}

/** The page's buttons, following the download. */
function Actions({
	download,
	size,
	later,
}: {
	download: Download;
	size: number;
	later: () => void;
}) {
	const { update } = useUpdate();
	if (!update) return null;
	if (download.status === "downloading") {
		const share = download.total ? download.written / download.total : 0;
		return (
			<>
				<View className="gap-1.5">
					<View className="h-2 overflow-hidden rounded-full bg-default">
						<View
							className="h-full rounded-full bg-accent"
							style={{ width: `${Math.round(share * 100)}%` }}
						/>
					</View>
					<Text
						className="text-center font-normal text-xs text-muted"
						accessibilityLiveRegion="polite"
					>
						{`Downloading · ${megabytes(download.written)} of ${megabytes(download.total)} · ${Math.round(share * 100)}%`}
					</Text>
				</View>
				<Button variant="outline" onPress={later}>
					<Button.Label>Keep using Zadaci</Button.Label>
				</Button>
			</>
		);
	}
	if (download.status === "ready") {
		return (
			<>
				<Button size="lg" onPress={() => void installUpdate()}>
					<Button.Label>Install update</Button.Label>
				</Button>
				<Button variant="ghost" onPress={later}>
					<Button.Label>Install later</Button.Label>
				</Button>
			</>
		);
	}
	return (
		<>
			{download.status === "failed" && (
				<Text className="text-center font-normal text-xs text-danger">
					{download.error}
				</Text>
			)}
			<Button size="lg" onPress={() => void startDownload(update)}>
				<Button.Label>
					{download.status === "failed"
						? "Try again"
						: `Update now · ${megabytes(size)}`}
				</Button.Label>
			</Button>
			<Button variant="ghost" onPress={later}>
				<Button.Label>Update later</Button.Label>
			</Button>
		</>
	);
}

/** The newer app waiting to be installed, if any, and whether its page is open. */
export function useUpdate() {
	return useSyncExternalStore(updateStore.subscribe, updateStore.get);
}

/** The reminder beside your avatar while a newer app waits (with the download's progress); opens its page. */
export function UpdateButton() {
	const { update, download } = useUpdate();
	const accent = useThemeColor("accent");
	const track = useThemeColor("border");
	const background = useThemeColor("background");
	if (!update) return null;
	const open = () => updateStore.set({ open: true });
	if (download.status === "downloading") {
		const share = download.total ? download.written / download.total : 0;
		const around = 2 * Math.PI * 13;
		return (
			<Pressable
				accessibilityRole="button"
				accessibilityLabel={`Downloading the update, ${Math.round(share * 100)}%`}
				onPress={open}
				className="size-9 items-center justify-center"
			>
				<Svg width={30} height={30} viewBox="0 0 30 30">
					<Circle
						cx={15}
						cy={15}
						r={13}
						stroke={track}
						strokeWidth={2.5}
						fill="none"
					/>
					<Circle
						cx={15}
						cy={15}
						r={13}
						stroke={accent}
						strokeWidth={2.5}
						fill="none"
						strokeLinecap="round"
						strokeDasharray={`${around * share} ${around}`}
						transform="rotate(-90 15 15)"
					/>
				</Svg>
				<View className="absolute">
					<Icon
						name="solar:download-minimalistic-linear"
						size={14}
						color={accent}
					/>
				</View>
			</Pressable>
		);
	}
	return (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={`Update available: version ${update.version}`}
			onPress={open}
			className="size-9 items-center justify-center"
		>
			<Icon
				name="solar:download-minimalistic-linear"
				size={19}
				color={accent}
			/>
			<View
				pointerEvents="none"
				className="absolute top-1 right-1 size-2.5 rounded-full border-2"
				style={{ borderColor: background, backgroundColor: accent }}
			/>
		</Pressable>
	);
}
