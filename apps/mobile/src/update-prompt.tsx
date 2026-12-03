import { format } from "date-fns";
import * as Network from "expo-network";
import * as Notifications from "expo-notifications";
import { Button, useThemeColor } from "heroui-native";
import { useEffect, useSyncExternalStore } from "react";
import {
	Alert,
	AppState,
	Image,
	Modal,
	Platform,
	Pressable,
	ScrollView,
	Text,
	View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle } from "react-native-svg";
import { toast } from "@zadaci/shared/lib/toast";
import { Icon, type IconName } from "@/icons";
import { speedLabel, timeLeft } from "@/lib/time-left";
import {
	cancelDownload,
	type Download,
	installUpdate,
	megabytes,
	pauseDownload,
	putOff,
	refreshUpdate,
	startDownload,
	updateStore,
	wasCancelled,
	wasPutOff,
} from "@/lib/update";

// The app updates itself, as Misri does: a newer APK on GitHub Releases opens this page (once per
// version), downloads inside the app and hands it to Android's installer.

// opening the app or coming back to it checks at most this often; opening the page always looks
// again (refreshUpdate's own minute aside)
const EVERY = 30 * 60 * 1000;

const SECTIONS: { kind: "new" | "fix"; title: string; icon: IconName }[] = [
	{ kind: "new", title: "What's new", icon: "solar:stars-linear" },
	{ kind: "fix", title: "Bug fixes", icon: "solar:bug-linear" },
];

const onWifi = () =>
	Network.getNetworkStateAsync()
		.then((n) => n.type === Network.NetworkStateType.WIFI)
		.catch(() => false);

// Android 13+ hides the download's notice and the "ready" notification without this
const askToNotify = () =>
	void Notifications.requestPermissionsAsync().catch(() => {});

/** "Check for updates": asks GitHub now and opens the page when there's a newer app. */
export async function runUpdateCheck() {
	try {
		const found = await refreshUpdate(0);
		if (found) updateStore.set({ open: true });
		else toast.success("You're on the latest version");
	} catch (error) {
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
		let active = true;
		const check = () => {
			refreshUpdate(EVERY)
				.then(async (found) => {
					if (!active || !found) return;
					// on Wi-Fi it downloads by itself; on mobile data it waits to be asked
					// (not one you cancelled: that waits to be started again)
					const idle = () =>
						active &&
						updateStore.get().download.status === "idle" &&
						!wasCancelled(found.tag);
					// checked again after the lookup: a tap may have started or paused it
					if (idle() && (await onWifi()) && idle()) void startDownload(found);
					if (!active || updateStore.get().open) return;
					// the page opens by itself once per version; the update button keeps it after
					if (await wasPutOff(found.tag)) return;
					if (active) updateStore.set({ open: true });
				})
				.catch(() => {});
		};
		check();
		const sub = AppState.addEventListener("change", (state) => {
			if (state === "active") check();
		});
		return () => {
			active = false;
			sub.remove();
		};
	}, []);

	// "ready to install", tapped (also when it started the app): straight to Android's installer
	useEffect(() => {
		if (Platform.OS !== "android") return;
		const tapped = (r: Notifications.NotificationResponse | null) => {
			if (!r?.notification.request.content.data?.install) return;
			updateStore.set({ open: true });
			void installUpdate().catch(() => {});
		};
		// only ours: any other tapped notification is left for the push handler to open its page
		const last = Notifications.getLastNotificationResponse();
		if (last?.notification.request.content.data?.install) {
			Notifications.clearLastNotificationResponse();
			tapped(last);
		}
		const sub = Notifications.addNotificationResponseReceivedListener(tapped);
		return () => sub.remove();
	}, []);

	// opened (the update button, a notification): the newest release, not the last one seen
	useEffect(() => {
		if (open) void refreshUpdate().catch(() => {});
	}, [open]);

	if (!update || !open) return null;
	const busy = ["downloading", "paused", "ready"].includes(download.status);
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
						{/* the app's own icon, as on the home screen */}
						<Image
							source={require("../assets/icon.png")}
							accessibilityIgnoresInvertColors
							style={{ width: 52, height: 52 }}
						/>
						<Text
							className="text-center font-display text-[26px] leading-[32px] text-foreground"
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
	if (download.status === "downloading" || download.status === "paused") {
		const running = download.status === "downloading";
		return (
			<>
				<Progress
					written={download.written}
					total={download.total}
					label={running ? "Downloading" : "Paused"}
					speed={running ? download.speed : 0}
				/>
				<View className="flex-row gap-2">
					<Button
						className="flex-1"
						variant={running ? "secondary" : "primary"}
						onPress={() => {
							if (running) return pauseDownload();
							askToNotify();
							void startDownload(update);
						}}
					>
						<Button.Label numberOfLines={1}>
							{running ? "Pause" : "Resume"}
						</Button.Label>
					</Button>
					<Button
						className="flex-1"
						variant="secondary"
						onPress={confirmCancel}
					>
						<Button.Label numberOfLines={1}>Cancel</Button.Label>
					</Button>
				</View>
				<Button variant="ghost" onPress={later}>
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
	// stopped part-way: carries on from where it got to
	const partWay = download.status === "failed" && download.written > 0;
	return (
		<>
			{download.status === "failed" && (
				<Text className="text-center font-normal text-xs text-danger">
					{download.error}
				</Text>
			)}
			{partWay && (
				<Progress
					written={download.written}
					total={download.total}
					label="Stopped"
				/>
			)}
			<Button
				size="lg"
				onPress={() => {
					askToNotify();
					void startDownload(update);
				}}
			>
				<Button.Label>
					{partWay
						? "Resume download"
						: download.status === "failed"
							? "Try again"
							: `Update now · ${megabytes(size)}`}
				</Button.Label>
			</Button>
			{partWay ? (
				<Button variant="ghost" onPress={confirmCancel}>
					<Button.Label>Cancel download</Button.Label>
				</Button>
			) : (
				<Button variant="ghost" onPress={later}>
					<Button.Label>Update later</Button.Label>
				</Button>
			)}
		</>
	);
}

/** Asks first: cancelling throws away what has come down so far. */
function confirmCancel() {
	Alert.alert(
		"Cancel the download?",
		"What has downloaded so far is deleted. You can start again any time.",
		[
			{ text: "Keep downloading", style: "cancel" },
			{
				text: "Cancel download",
				style: "destructive",
				onPress: cancelDownload,
			},
		],
	);
}

/** The bar, how much has come down, and while downloading the speed and time left. */
function Progress({
	written,
	total,
	label,
	speed = 0,
}: {
	written: number;
	total: number;
	label: string;
	/** bytes a second while downloading; 0 hides the estimate */
	speed?: number;
}) {
	const percent = Math.round((total ? written / total : 0) * 100);
	const left = timeLeft(total - written, speed);
	return (
		<View className="gap-1.5">
			<View className="h-2 overflow-hidden rounded-full bg-default">
				<View
					className={`h-full rounded-full ${label === "Downloading" ? "bg-accent" : "bg-muted"}`}
					style={{ width: `${percent}%` }}
				/>
			</View>
			<Text
				className="text-center font-normal text-xs text-muted"
				accessibilityLiveRegion="polite"
			>
				{`${label} · ${megabytes(written)} of ${megabytes(total)} · ${percent}%`}
			</Text>
			{label === "Downloading" && (
				<Text className="text-center font-normal text-xs text-muted">
					{left
						? `${speedLabel(speed)} · ${left}`
						: "Working out the time left…"}
				</Text>
			)}
		</View>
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
	if (download.status === "downloading" || download.status === "paused") {
		const share = download.total ? download.written / download.total : 0;
		const around = 2 * Math.PI * 13;
		const running = download.status === "downloading";
		return (
			<Pressable
				accessibilityRole="button"
				accessibilityLabel={`${running ? "Downloading" : "Paused"}: the update, ${Math.round(share * 100)}%`}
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
						name={
							running
								? "solar:download-minimalistic-linear"
								: "solar:pause-linear"
						}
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
