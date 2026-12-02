import * as Clipboard from "expo-clipboard";
import * as WebBrowser from "expo-web-browser";
import { Button, Skeleton, Spinner, useThemeColor } from "heroui-native";
import { useState } from "react";
import { Modal, Pressable, Text, TextInput, View } from "react-native";
import {
	AI_STATUS,
	type AiKey,
	type AiStatus,
	REMOVE_AI_KEY,
	SET_AI_KEY,
	SET_AI_MODEL,
	USE_AI_KEY,
} from "@zadaci/shared/graphql/operations";
import { PROVIDERS, type Provider } from "@zadaci/shared/lib/ai/providers";
import { toast } from "@zadaci/shared/lib/toast";
import { Icon } from "@/icons";
import { graphql } from "@/lib/api";
import { useQuery } from "@/lib/query";
import { Sheet } from "@/workspace/sheet";
import { noOutline, PickPill, useQ } from "@/workspace/task-bits";
import { SettingsHeader } from "./ui";

// The website's Settings → Zad (components/settings/ai-section.tsx): the free daily allowance, and
// your own keys for Claude, ChatGPT, Gemini or OpenRouter as cards you connect through a short
// guided sheet. Keys go to the server once and never come back; only their last characters show.

const fail = (title: string) => (e: unknown) =>
	toast.error(title, { desc: (e as Error).message });

const shortName = (p: Provider) => p.label.replace(/ \(.*\)$/, "");

/** Zad's settings; takes only its title, as on the website. */
export function AiSection({ title }: { title: string }) {
	const q = useQ();
	const fetched = useQuery(AI_STATUS, {});
	// each key change answers with the whole status, which replaces the one shown
	const [saved, setSaved] = useState<AiStatus>();
	const status = saved ?? fetched.data?.aiStatus;
	const save = (s: AiStatus) => setSaved(s);
	const [connecting, setConnecting] = useState<Provider | null>(null);
	const active = status?.keys.find((k) => k.active);
	const limit = status?.limit ?? 2;
	const left = status ? Math.max(0, limit - status.used) : null;
	const use = (provider: string | null) =>
		void graphql(USE_AI_KEY, { provider })
			.then((d) => save(d.useAiKey))
			.catch(fail("Couldn't switch"));

	return (
		<>
			<SettingsHeader
				title={title}
				lead={`Zad, your assistant, gives you ${limit} free messages a day. Connect your own Claude, ChatGPT, Gemini or OpenRouter key to use it as much as you like, with the model you choose.`}
			/>
			<View className="gap-2.5">
				<Card
					on={!active}
					logo={<Icon name="hugeicons:ai-magic" size={20} color={q.text2} />}
					name="Shared free models"
					sub={
						left === null ? (
							<Skeleton className="mt-1 h-3 w-40 rounded-md" />
						) : (
							`${left} of ${limit} messages left today`
						)
					}
					right={
						!status ? null : !active ? (
							<InUse />
						) : (
							<Button size="sm" variant="secondary" onPress={() => use(null)}>
								<Button.Label>Use this</Button.Label>
							</Button>
						)
					}
				/>
				{PROVIDERS.map((p) => (
					<ProviderCard
						key={p.id}
						provider={p}
						loading={!status}
						saved={status?.keys.find((k) => k.provider === p.id)}
						onConnect={() => setConnecting(p)}
						onUse={() => use(p.id)}
						onSaved={save}
					/>
				))}
			</View>
			<Note>
				Keys are checked with the provider, then encrypted and tied to your
				account before they're stored. Nobody can see them again: not you, other
				members or workspace admins. They're used only to send your assistant
				messages to that provider, and you can remove them any time.
			</Note>
			{connecting && (
				<ConnectSheet
					provider={connecting}
					replacing={!!status?.keys.some((k) => k.provider === connecting.id)}
					onClose={() => setConnecting(null)}
					onSaved={save}
				/>
			)}
		</>
	);
}

/** One option, the one in use outlined in the accent. */
function Card({
	on,
	logo,
	name,
	sub,
	right,
}: {
	on?: boolean;
	logo: React.ReactNode;
	name: string;
	sub: React.ReactNode;
	right: React.ReactNode;
}) {
	const q = useQ();
	const accent = useThemeColor("accent");
	return (
		<View
			className="flex-row items-center gap-3 rounded-xl border bg-surface p-3"
			style={{ borderColor: on ? accent : q.borderStrong }}
		>
			<View
				className="size-10 items-center justify-center rounded-lg"
				style={{ backgroundColor: q.surface2 }}
			>
				{logo}
			</View>
			<View className="min-w-0 flex-1">
				<Text
					numberOfLines={1}
					className="font-semibold text-sm text-foreground"
				>
					{name}
				</Text>
				{typeof sub === "string" ? (
					<Text
						numberOfLines={2}
						className="font-normal text-xs"
						style={{ color: q.text3 }}
					>
						{sub}
					</Text>
				) : (
					sub
				)}
			</View>
			{right}
		</View>
	);
}

function InUse() {
	const accent = useThemeColor("accent");
	return (
		<View
			className="rounded-full px-2 py-0.5"
			style={{ backgroundColor: `${accent}22` }}
		>
			<Text className="font-medium text-xs" style={{ color: accent }}>
				In use
			</Text>
		</View>
	);
}

function Note({ children }: { children: React.ReactNode }) {
	const q = useQ();
	return (
		<View className="mt-4 flex-row gap-1.5">
			<Icon
				name="solar:lock-keyhole-minimalistic-linear"
				size={14}
				color={q.text3}
			/>
			<Text
				className="flex-1 font-normal text-xs leading-[18px]"
				style={{ color: q.text3 }}
			>
				{children}
			</Text>
		</View>
	);
}

/** The provider's mark: its initial (the app doesn't ship brand logos). */
function Logo({ provider }: { provider: Provider }) {
	const q = useQ();
	return (
		<Text className="font-bold text-base" style={{ color: q.text2 }}>
			{shortName(provider).slice(0, 1)}
		</Text>
	);
}

function ProviderCard({
	provider,
	saved,
	loading,
	onConnect,
	onUse,
	onSaved,
}: {
	provider: Provider;
	saved?: AiKey;
	loading: boolean;
	onConnect: () => void;
	onUse: () => void;
	onSaved: (s: AiStatus) => void;
}) {
	const q = useQ();
	const model = provider.models.find((m) => m.id === saved?.model);
	return (
		<Card
			on={saved?.active}
			logo={<Logo provider={provider} />}
			name={provider.label}
			sub={
				loading ? (
					<Skeleton className="mt-1 h-3 w-24 rounded-md" />
				) : saved ? (
					`Connected · ${saved.hint}${model?.id ? ` · ${model.label.replace(/ \(.*\)$/, "")}` : ""}`
				) : (
					"Not connected"
				)
			}
			right={
				loading ? null : !saved ? (
					<Button size="sm" variant="secondary" onPress={onConnect}>
						<Icon name="solar:link-round-linear" size={14} color={q.text2} />
						<Button.Label>Connect</Button.Label>
					</Button>
				) : (
					<View className="flex-row items-center gap-1">
						{saved.active ? (
							<InUse />
						) : (
							<Button size="sm" variant="secondary" onPress={onUse}>
								<Button.Label>Use this</Button.Label>
							</Button>
						)}
						<PickPill
							label={`${provider.label} options`}
							width={270}
							className="size-8 items-center justify-center rounded-lg"
							pill={
								<Icon name="solar:menu-dots-bold" size={16} color={q.text2} />
							}
							items={[
								...(provider.models.length > 1
									? provider.models.map((m) => ({
											id: `model:${m.id}`,
											name: m.label,
											on: m.id === saved.model,
										}))
									: []),
								{
									id: "replace",
									name: "Replace key",
									separator: provider.models.length > 1,
								},
								{ id: "remove", name: "Remove key" },
							]}
							onPick={(id) => {
								if (id === "replace") return onConnect();
								if (id === "remove")
									return void toast
										.promise(
											graphql(REMOVE_AI_KEY, { provider: provider.id }).then(
												(d) => onSaved(d.removeAiKey),
											),
											{
												loading: "Removing the key…",
												success: `${provider.label} key removed`,
												error: "Couldn't remove the key",
											},
										)
										.catch(() => {});
								void graphql(SET_AI_MODEL, {
									provider: provider.id,
									model: id.slice("model:".length),
								})
									.then((d) => onSaved(d.setAiModel))
									.catch(fail("Couldn't change the model"));
							}}
						/>
					</View>
				)
			}
		/>
	);
}

/** A guided connect: where to get the key, paste it, pick a model; it's checked before saving. */
function ConnectSheet({
	provider,
	replacing,
	onClose,
	onSaved,
}: {
	provider: Provider;
	replacing: boolean;
	onClose: () => void;
	onSaved: (s: AiStatus) => void;
}) {
	const q = useQ();
	const accent = useThemeColor("accent");
	const danger = useThemeColor("danger");
	const onAccent = useThemeColor("accent-foreground");
	const [key, setKey] = useState("");
	const [show, setShow] = useState(false);
	const [model, setModel] = useState(provider.models[0]?.id ?? "");
	const [err, setErr] = useState("");
	const [busy, setBusy] = useState(false);
	const looksRight = provider.keyPattern.test(key.trim());

	const submit = async () => {
		if (!key.trim() || busy) return;
		setErr("");
		setBusy(true);
		try {
			const d = await graphql(SET_AI_KEY, {
				provider: provider.id,
				key: key.trim(),
				model,
			});
			onSaved(d.setAiKey);
			toast.success(`${shortName(provider)} connected; Zad uses it now`);
			onClose();
		} catch (e) {
			setErr((e as Error).message);
			setBusy(false);
		}
	};
	const paste = async () => {
		try {
			setKey((await Clipboard.getStringAsync()).trim());
			setErr("");
		} catch {
			setErr("Couldn't read the clipboard. Paste into the box instead.");
		}
	};
	const step = (n: number, body: React.ReactNode) => (
		<View className="flex-row items-start gap-2.5">
			<View
				className="size-5 items-center justify-center rounded-full"
				style={{ backgroundColor: q.surface2 }}
			>
				<Text className="font-semibold text-[11px] text-foreground">{n}</Text>
			</View>
			<Text className="flex-1 font-normal text-sm leading-5 text-foreground">
				{body}
			</Text>
		</View>
	);

	return (
		<Modal transparent visible animationType="none" onRequestClose={onClose}>
			<Sheet
				title={`${replacing ? "Replace your" : "Connect"} ${shortName(provider)} key`}
				busy={busy}
				onClose={onClose}
				footer={
					<>
						<Button
							size="lg"
							onPress={() => void submit()}
							isDisabled={!key.trim() || busy}
						>
							{busy ? (
								<Spinner color={onAccent} />
							) : (
								<Button.Label>Check and save</Button.Label>
							)}
						</Button>
						<Button
							size="lg"
							variant="outline"
							onPress={onClose}
							isDisabled={busy}
						>
							<Button.Label>Cancel</Button.Label>
						</Button>
					</>
				}
			>
				<View className="gap-4 px-4 pb-4">
					<View className="gap-2.5">
						{step(
							1,
							<>
								Open{" "}
								<Text
									accessibilityRole="link"
									style={{ color: accent }}
									onPress={() =>
										void WebBrowser.openBrowserAsync(provider.keysUrl)
									}
								>
									your {shortName(provider)} keys page ↗
								</Text>{" "}
								and create a new key.
							</>,
						)}
						{step(2, "Copy it and paste it below.")}
					</View>
					<View className="gap-1.5">
						<Text className="font-medium text-sm text-foreground">API key</Text>
						<View
							className="h-11 flex-row items-center gap-2 rounded-lg border bg-field pl-3 pr-1"
							style={{ borderColor: err ? danger : q.borderStrong }}
						>
							<Logo provider={provider} />
							<TextInput
								accessibilityLabel="API key"
								secureTextEntry={!show}
								autoComplete="off"
								autoCapitalize="none"
								autoCorrect={false}
								autoFocus
								placeholder={provider.keyExample}
								placeholderTextColor={q.text3}
								value={key}
								onChangeText={(v) => {
									setKey(v);
									setErr("");
								}}
								className="h-full min-w-0 flex-1 font-normal text-sm text-foreground"
								style={{ ...noOutline, paddingVertical: 0 }}
							/>
							{!!key && (
								<Pressable
									accessibilityRole="button"
									accessibilityLabel={show ? "Hide the key" : "Show the key"}
									onPress={() => setShow(!show)}
									className="size-8 items-center justify-center"
								>
									<Icon
										name={show ? "solar:eye-closed-linear" : "solar:eye-linear"}
										size={16}
										color={q.text2}
									/>
								</Pressable>
							)}
							<Button size="sm" variant="ghost" onPress={() => void paste()}>
								<Button.Label>Paste</Button.Label>
							</Button>
						</View>
						<Text
							className="font-normal text-xs"
							style={{ color: err ? danger : q.text3 }}
							accessibilityLiveRegion="polite"
						>
							{err ||
								(key && !looksRight
									? `${shortName(provider)} keys usually look like ${provider.keyExample}`
									: "We check it with the provider before saving.")}
						</Text>
					</View>
					{provider.models.length > 1 && (
						<View className="gap-1.5">
							<Text className="font-medium text-sm text-foreground">Model</Text>
							<View className="flex-row flex-wrap gap-1.5">
								{provider.models.map((m) => {
									const on = m.id === model;
									return (
										<Pressable
											key={m.id}
											accessibilityRole="button"
											accessibilityState={{ selected: on }}
											onPress={() => setModel(m.id)}
											className="rounded-lg border px-2.5 py-1.5"
											style={{
												borderColor: on ? accent : q.borderStrong,
												backgroundColor: on ? `${accent}1a` : undefined,
											}}
										>
											<Text
												className="font-medium text-[12.5px]"
												style={{ color: on ? accent : q.text2 }}
											>
												{m.label}
											</Text>
										</Pressable>
									);
								})}
							</View>
						</View>
					)}
					<Note>
						Encrypted before it's stored and never shown again. Your provider
						bills you for what Zad uses.
					</Note>
				</View>
			</Sheet>
		</Modal>
	);
}
