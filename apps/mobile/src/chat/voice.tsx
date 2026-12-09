import {
	AudioModule,
	RecordingPresets,
	setAudioModeAsync,
	useAudioPlayer,
	useAudioPlayerStatus,
	useAudioRecorder,
	useAudioRecorderState,
} from "expo-audio";
import { File } from "expo-file-system";
import { useThemeColor } from "heroui-native";
import { Platform, Pressable, Text, View } from "react-native";
import type { ChatAttachment } from "@zadaci/shared/graphql/chat-operations";
import { toast } from "@zadaci/shared/lib/toast";
import { Icon } from "@/icons";
import { useQ } from "@/workspace/task-bits";

// Voice notes, as the website's (components/chat/chat-files.tsx): record with the microphone,
// attach it to the next message, and play it in place.

/** "0:07", "12:30". */
export const clock = (s: number) =>
	`${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** A recorded voice note, shaped like a picked file. */
export type Recorded = {
	uri: string;
	name: string;
	mimeType: string;
	size: number;
	seconds: number;
	/** the web preview's recording, which the upload needs */
	file?: Blob;
};

/** The microphone: start() asks for it, then stop(true) hands back the note, stop(false) drops it. */
export function useVoiceNote(onDone: (note: Recorded) => void) {
	const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
	const state = useAudioRecorderState(recorder, 250);
	const start = async () => {
		const perm = await AudioModule.requestRecordingPermissionsAsync();
		if (!perm.granted) {
			toast.error("Microphone blocked", {
				desc: "Allow the microphone for Zadaci to record a voice note.",
			});
			return;
		}
		try {
			await setAudioModeAsync({
				playsInSilentMode: true,
				allowsRecording: true,
			});
			await recorder.prepareToRecordAsync();
			recorder.record();
		} catch (e) {
			toast.error("Couldn't start recording", { desc: (e as Error).message });
		}
	};
	const stop = async (keep: boolean) => {
		const seconds = Math.max(1, Math.round(state.durationMillis / 1000));
		await recorder.stop().catch(() => {});
		await setAudioModeAsync({ allowsRecording: false }).catch(() => {});
		const uri = recorder.uri;
		if (!keep || !uri) return;
		if (Platform.OS === "web") {
			const file = await (await fetch(uri)).blob();
			onDone({
				uri,
				name: "Voice note.webm",
				mimeType: file.type || "audio/webm",
				size: file.size,
				seconds,
				file,
			});
		} else
			onDone({
				uri,
				name: "Voice note.m4a",
				mimeType: "audio/mp4",
				size: new File(uri).size,
				seconds,
			});
	};
	return {
		recording: state.isRecording,
		seconds: Math.round(state.durationMillis / 1000),
		start,
		stop,
	};
}

/** Shown in place of the message box while recording: the time, Discard, and Stop and attach. */
export function RecordingBar({
	seconds,
	onStop,
}: {
	seconds: number;
	onStop: (keep: boolean) => void;
}) {
	const q = useQ();
	return (
		<View
			accessibilityLiveRegion="polite"
			className="min-h-10 flex-1 flex-row items-center gap-2.5 rounded-2xl border border-border bg-field px-3"
		>
			<View
				className="size-2.5 rounded-full"
				style={{ backgroundColor: q.red }}
			/>
			<Text className="flex-1 font-medium text-[15px] text-foreground">
				Recording {clock(seconds)}
			</Text>
			<Pressable
				accessibilityRole="button"
				accessibilityLabel="Discard voice note"
				onPress={() => onStop(false)}
				hitSlop={6}
				className="size-8 items-center justify-center"
			>
				<Icon name="solar:trash-bin-trash-linear" size={19} color={q.text2} />
			</Pressable>
			<Pressable
				accessibilityRole="button"
				accessibilityLabel="Stop and attach"
				onPress={() => onStop(true)}
				hitSlop={6}
				className="size-8 items-center justify-center"
			>
				<Icon name="solar:stop-circle-bold" size={22} color={q.red} />
			</Pressable>
		</View>
	);
}

/** A voice note or audio file in a message: play or pause, how far along, and how long. */
export function VoicePlayer({ a }: { a: ChatAttachment }) {
	const q = useQ();
	const accent = useThemeColor("accent");
	const player = useAudioPlayer(a.url, { updateInterval: 250 });
	const s = useAudioPlayerStatus(player);
	const total = s.duration || a.seconds || 0;
	const pct = total ? Math.min(100, (s.currentTime / total) * 100) : 0;
	const toggle = () => {
		if (s.playing) return player.pause();
		if (s.didJustFinish || (total && s.currentTime >= total - 0.1))
			void player.seekTo(0);
		player.play();
	};
	return (
		<View className="w-64 flex-row items-center gap-2.5 self-start rounded-xl border border-border bg-surface px-2.5 py-2">
			<Pressable
				accessibilityRole="button"
				accessibilityLabel={s.playing ? "Pause" : `Play ${a.name}`}
				onPress={toggle}
				className="size-8 items-center justify-center rounded-full"
				style={{ backgroundColor: accent }}
			>
				<Icon
					name={s.playing ? "solar:pause-bold" : "solar:play-bold"}
					size={14}
					color="#fff"
				/>
			</Pressable>
			<View
				className="h-1 flex-1 overflow-hidden rounded-full"
				style={{ backgroundColor: q.surface2 }}
			>
				<View
					className="h-full rounded-full"
					style={{ width: `${pct}%`, backgroundColor: accent }}
				/>
			</View>
			<Text className="text-[12px]" style={{ color: q.text3 }}>
				{clock(s.playing || s.currentTime ? s.currentTime : total)}
			</Text>
		</View>
	);
}
