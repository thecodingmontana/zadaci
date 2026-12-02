import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import {
	Button,
	Input,
	Label,
	Spinner,
	TextField,
	useThemeColor,
} from "heroui-native";
import { type ReactNode, useEffect, useState } from "react";
import {
	KeyboardAvoidingView,
	Pressable,
	ScrollView,
	Share,
	Text,
	View,
} from "react-native";
import Animated, {
	Easing,
	FadeInDown,
	FadeInRight,
	useAnimatedStyle,
	useSharedValue,
	withTiming,
} from "react-native-reanimated";
import { useUniwind } from "uniwind";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
	COMPLETE_ONBOARDING,
	SLUG_AVAILABLE,
} from "@zadaci/shared/graphql/operations";
import {
	EMAIL_RE,
	MAX_INVITES,
	slugify,
	TEAM_SIZES,
	TEMPLATES,
	USE_CASES,
	VIEWS,
} from "@zadaci/shared/lib/onboarding";
import { toast } from "@zadaci/shared/lib/toast";
import { Icon, type IconName } from "@/icons";
import { graphql } from "@/lib/api";
import { authClient, signOut } from "@/lib/auth";
import * as SecureStore from "@/lib/storage";
import { toggleTheme } from "@/lib/theme";
import { setWorkspace, useHasWorkspace } from "@/lib/workspaces";
import { SITE_URL } from "@/lib/config";

// A new account's first stop (the website's routes/_authed/onboarding.tsx, for the phone): what
// you work on, your workspace, how you work, a first project and your team, then it's made.

const STEPS = 5;

/** The shared choices name Iconify classes ("icon-[solar--target-bold]"); the app's icons are named by their id. */
const iconOf = (cls: string) =>
	cls.slice("icon-[".length, -1).replace("--", ":") as IconName;

type Created = { slug: string; inviteCode: string; invites: number };

/** The answers so far, kept on the phone while setting up (the website keeps them in the browser). */
type Draft = {
	step: number;
	use: string[];
	ws: string;
	url: string;
	urlTouched: boolean;
	view: string;
	size: string;
	proj: string;
	projTouched: boolean;
	tmpl: string;
	invites: string[];
};

export default function Onboarding() {
	const insets = useSafeAreaInsets();
	const foreground = useThemeColor("foreground");
	const accent = useThemeColor("accent");
	const onAccent = useThemeColor("accent-foreground");
	const [step, setStep] = useState(0);
	const [use, setUse] = useState<string[]>([]);
	const [ws, setWs] = useState("");
	const [url, setUrl] = useState("");
	const [urlTouched, setUrlTouched] = useState(false);
	const [view, setView] = useState("board");
	const [size, setSize] = useState("2-10");
	const [proj, setProj] = useState("Website Launch");
	const [projTouched, setProjTouched] = useState(false);
	const [tmpl, setTmpl] = useState("web");
	const [invites, setInvites] = useState<string[]>(() =>
		Array(MAX_INVITES).fill(""),
	);
	const [errors, setErrors] = useState<{ ws?: string; url?: string }>({});
	const [saving, setSaving] = useState(false);
	const [created, setCreated] = useState<Created | null>(null);
	const slugStatus = useSlugStatus(url);
	const { theme } = useUniwind();
	const hasWorkspace = useHasWorkspace();
	const userId = authClient.useSession().data?.user.id;

	// where you got to, kept on this phone so leaving and coming back picks up there
	const draftKey = `zadaci.onboarding.${userId}`;
	const [restored, setRestored] = useState(false);
	// oxlint-disable-next-line react-hooks/exhaustive-deps -- read once, when the account is known
	useEffect(() => {
		if (!userId) return;
		SecureStore.getItemAsync(draftKey)
			.then((saved) => {
				const d = saved ? (JSON.parse(saved) as Draft) : null;
				if (!d) return;
				setStep(Math.min(d.step, 4));
				setUse(d.use);
				setWs(d.ws);
				setUrl(d.url);
				setUrlTouched(d.urlTouched);
				setView(d.view);
				setSize(d.size);
				setProj(d.proj);
				setProjTouched(d.projTouched);
				setTmpl(d.tmpl);
				setInvites(d.invites);
			})
			.catch(() => {})
			.finally(() => setRestored(true));
	}, [userId]);
	// oxlint-disable-next-line react-hooks/exhaustive-deps -- save whenever an answer changes
	useEffect(() => {
		if (!restored) return;
		const save =
			step === STEPS
				? SecureStore.deleteItemAsync(draftKey)
				: SecureStore.setItemAsync(
						draftKey,
						JSON.stringify({
							step,
							use,
							ws,
							url,
							urlTouched,
							view,
							size,
							proj,
							projTouched,
							tmpl,
							invites,
						} satisfies Draft),
					);
		save.catch(() => {});
	}, [
		restored,
		step,
		use,
		ws,
		url,
		urlTouched,
		view,
		size,
		proj,
		projTouched,
		tmpl,
		invites,
	]);

	// as on the website: back to your workspaces if you have one, otherwise leaving signs out
	const [leaving, setLeaving] = useState(false);
	async function exit() {
		if (created || hasWorkspace) return router.replace("/");
		setLeaving(true);
		const error = await signOut();
		setLeaving(false);
		if (error) toast.error("Couldn't sign out", { desc: error });
	}

	const inviteLink = created ? `${SITE_URL}/join/${created.inviteCode}` : "";
	function copyInvite() {
		void toast
			.promise(Clipboard.setStringAsync(inviteLink), {
				loading: "Copying invite link…",
				success: "Invite link copied",
				error: "Couldn't copy the invite link",
			})
			.catch(() => {});
	}

	const template = TEMPLATES.find((t) => t.id === tmpl) ?? TEMPLATES[1];
	const viewLabel = VIEWS.find((v) => v.id === view)?.label ?? "Board";

	function go(to: number) {
		setStep(to);
		void Haptics.selectionAsync();
	}

	async function finish(sendInvites: boolean) {
		const emails = sendInvites
			? invites.map((e) => e.trim()).filter(Boolean)
			: [];
		const bad = emails.find((e) => !EMAIL_RE.test(e));
		if (bad) return toast.error(`${bad} isn't a valid email address`);
		setSaving(true);
		try {
			const data = await graphql(COMPLETE_ONBOARDING, {
				input: {
					useCases: use,
					name: ws.trim(),
					slug: url,
					defaultView: view,
					teamSize: size,
					projectName: proj.trim(),
					templateId: tmpl,
					invites: emails,
				},
			});
			setCreated({
				slug: data.completeOnboarding.slug,
				inviteCode: data.completeOnboarding.inviteCode,
				invites: emails.length,
			});
			setWorkspace(data.completeOnboarding.slug);
			go(STEPS);
		} catch (error) {
			const message =
				error instanceof Error ? error.message : "Something went wrong.";
			if (message.includes("URL")) {
				setErrors({ url: message });
				return go(1);
			}
			toast.error("Couldn't create your workspace", { desc: message });
		} finally {
			setSaving(false);
		}
	}

	function next() {
		if (step === 0 && !use.length)
			return toast.error("Pick what you're working on to continue");
		if (step === 1) {
			if (!ws.trim())
				return setErrors({ ws: "Name your workspace to continue" });
			if (!url) return setErrors({ url: "Pick a URL for your workspace" });
			if (slugStatus === "taken")
				return setErrors({ url: "That URL is taken. Try another one." });
		}
		if (step === 3 && !proj.trim())
			return toast.error("Give your project a name");
		if (step === 4) return void finish(true);
		go(step + 1);
	}

	let title = "";
	let lead = "";
	let body: ReactNode = null;
	if (step === 0) {
		title = "What are you working on?";
		lead =
			"Pick all that apply. We'll tailor templates and views to fit. You can change this later.";
		body = (
			<Grid>
				{USE_CASES.map((o) => (
					<Option
						key={o.id}
						checked={use.includes(o.id)}
						onPress={() =>
							setUse((u) =>
								u.includes(o.id) ? u.filter((x) => x !== o.id) : [...u, o.id],
							)
						}
						icon={iconOf(o.icon)}
						title={o.name}
						desc={o.desc}
						multiple
					/>
				))}
			</Grid>
		);
	} else if (step === 1) {
		title = "Create your workspace";
		lead = "A workspace is where your team's projects live.";
		body = (
			<View className="gap-4">
				<TextField isInvalid={Boolean(errors.ws)}>
					<Label>Workspace name</Label>
					<Input
						value={ws}
						autoFocus
						placeholder="e.g. Acme Inc."
						onChangeText={(value) => {
							setWs(value);
							setErrors({});
							if (!urlTouched) setUrl(slugify(value));
						}}
						returnKeyType="next"
						onSubmitEditing={next}
					/>
					{errors.ws && <Hint tone="danger">{errors.ws}</Hint>}
				</TextField>
				<TextField isInvalid={Boolean(errors.url) || slugStatus === "taken"}>
					<Label>Workspace URL</Label>
					<View className="flex-row items-stretch">
						<View className="justify-center rounded-l-xl border border-r-0 border-border bg-surface-secondary px-3">
							<Text className="font-normal text-sm text-muted">/w/</Text>
						</View>
						<Input
							className="flex-1 rounded-l-none"
							value={url}
							placeholder="acme-inc"
							autoCapitalize="none"
							autoCorrect={false}
							onChangeText={(value) => {
								setUrl(slugify(value));
								setUrlTouched(true);
								setErrors({});
							}}
							returnKeyType="next"
							onSubmitEditing={next}
						/>
					</View>
					{errors.url ? (
						<Hint tone="danger">{errors.url}</Hint>
					) : (
						url && <SlugHint slug={url} status={slugStatus} />
					)}
				</TextField>
			</View>
		);
	} else if (step === 2) {
		title = "How does your team work?";
		lead = "We'll set your default project view.";
		body = (
			<View className="gap-6">
				<Grid>
					{VIEWS.map((o) => (
						<Option
							key={o.id}
							checked={view === o.id}
							onPress={() => setView(o.id)}
							icon={iconOf(o.icon)}
							title={o.name}
							desc={o.desc}
						/>
					))}
				</Grid>
				<View className="gap-2">
					<Text className="font-medium text-sm text-foreground">Team size</Text>
					<View className="flex-row flex-wrap gap-0.5 self-start rounded-lg bg-surface-secondary p-0.5">
						{TEAM_SIZES.map((s) => (
							<Pressable
								key={s}
								accessibilityRole="radio"
								accessibilityState={{ checked: size === s }}
								onPress={() => {
									setSize(s);
									void Haptics.selectionAsync();
								}}
								className={`rounded-md px-3 py-1.5 ${size === s ? "bg-surface shadow-sm" : ""}`}
							>
								<Text
									className={`font-medium text-xs ${size === s ? "text-foreground" : "text-muted"}`}
								>
									{s}
								</Text>
							</Pressable>
						))}
					</View>
				</View>
			</View>
		);
	} else if (step === 3) {
		title = "Create your first project";
		lead = "Start from a template or a blank project.";
		body = (
			<View className="gap-5">
				<TextField>
					<Label>Project name</Label>
					<Input
						value={proj}
						onChangeText={(value) => {
							setProj(value);
							setProjTouched(true);
						}}
						returnKeyType="next"
						onSubmitEditing={next}
					/>
				</TextField>
				<Grid>
					{TEMPLATES.map((t) => (
						<Option
							key={t.id}
							checked={tmpl === t.id}
							onPress={() => {
								setTmpl(t.id);
								if (!projTouched)
									setProj(t.name === "Website" ? "Website Launch" : t.name);
							}}
							icon={iconOf(t.icon)}
							title={t.name}
							desc={`${t.tasks.length} starter tasks`}
						/>
					))}
				</Grid>
			</View>
		);
	} else if (step === 4) {
		title = "Invite your team";
		lead =
			"Zadaci works best with your teammates. They can join with your invite link once your workspace is ready.";
		body = (
			<View className="gap-2.5">
				{invites.map((value, i) => (
					<TextField
						// oxlint-disable-next-line react/no-array-index-key -- a fixed set of inputs
						key={i}
					>
						<Input
							value={value}
							autoFocus={i === 0}
							placeholder="teammate@company.com"
							accessibilityLabel={`Teammate email ${i + 1}`}
							keyboardType="email-address"
							autoCapitalize="none"
							autoCorrect={false}
							onChangeText={(text) =>
								setInvites((list) => list.map((v, j) => (j === i ? text : v)))
							}
							returnKeyType={i === MAX_INVITES - 1 ? "send" : "next"}
							onSubmitEditing={i === MAX_INVITES - 1 ? next : undefined}
						/>
					</TextField>
				))}
			</View>
		);
	} else if (created) {
		title = "Your workspace is ready";
		lead = "Here's what we set up for you.";
		const rows: { icon: IconName; title: string; sub: string }[] = [
			{
				icon: "buildings",
				title: `Workspace “${ws.trim()}”`,
				sub: `/w/${created.slug}`,
			},
			{
				icon: iconOf(template.icon),
				title: `Project “${proj.trim()}”`,
				sub: `${template.tasks.length} starter tasks · ${viewLabel} view`,
			},
			{
				icon: "userPlus",
				title: created.invites
					? `${created.invites} invite${created.invites > 1 ? "s" : ""} saved`
					: "No invites yet",
				sub: created.invites
					? "They'll appear in Members once they join"
					: "Invite people any time with your invite link",
			},
		];
		body = (
			<View className="overflow-hidden rounded-xl border border-border bg-surface">
				{rows.map((row, i) => (
					<Animated.View
						key={row.title}
						entering={FadeInDown.delay(120 * i).duration(380)}
						className={`flex-row items-center gap-3 px-3.5 py-3 ${i ? "border-t border-border" : ""}`}
					>
						<View className="size-8 items-center justify-center rounded-lg bg-accent/15">
							<Icon name={row.icon} size={16} color={accent} />
						</View>
						<View className="min-w-0 flex-1">
							<Text
								numberOfLines={1}
								className="font-medium text-sm text-foreground"
							>
								{row.title}
							</Text>
							<Text
								numberOfLines={1}
								className="font-normal text-xs text-muted"
							>
								{row.sub}
							</Text>
						</View>
						<Icon name="tick" size={16} color="#16a34a" />
					</Animated.View>
				))}
			</View>
		);
	}

	const ready = step === STEPS && created;
	const nav = (
		<View className="mt-2 flex-row items-center justify-between">
			{step > 0 ? (
				<Button variant="ghost" size="sm" onPress={() => go(step - 1)}>
					<Icon name="arrowLeft" size={15} color={foreground} />
					<Button.Label>Back</Button.Label>
				</Button>
			) : (
				<View />
			)}
			<View className="flex-row items-center gap-1">
				{step === 4 && (
					<Button
						variant="ghost"
						size="sm"
						onPress={() => finish(false)}
						isDisabled={saving}
					>
						<Button.Label>Skip for now</Button.Label>
					</Button>
				)}
				<Button size="sm" onPress={next} isDisabled={saving}>
					{saving ? (
						<Spinner size="sm" color={onAccent} />
					) : (
						<>
							<Button.Label>
								{step === 4 ? "Send invites" : "Continue"}
							</Button.Label>
							<Icon name="arrowRight" size={15} color={onAccent} />
						</>
					)}
				</Button>
			</View>
		</View>
	);
	return (
		<KeyboardAvoidingView className="flex-1 bg-background" behavior="padding">
			<View
				className="flex-row items-center justify-end px-5 pb-2"
				style={{ paddingTop: insets.top + 10 }}
			>
				<View className="flex-row items-center gap-1">
					<Button variant="ghost" size="sm" onPress={exit} isDisabled={leaving}>
						{leaving && <Spinner size="sm" />}
						<Button.Label>Exit setup</Button.Label>
					</Button>
					<Pressable
						accessibilityRole="button"
						accessibilityLabel={theme === "dark" ? "Light theme" : "Dark theme"}
						onPress={() => toggleTheme(theme)}
						hitSlop={8}
						className="size-9 items-center justify-center"
					>
						<Icon
							name={theme === "dark" ? "sun" : "moon"}
							size={18}
							color={foreground}
						/>
					</Pressable>
				</View>
			</View>
			<ScrollView
				contentContainerClassName="grow px-5 pt-8"
				contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}
				keyboardShouldPersistTaps="handled"
			>
				<View className="mb-4 flex-row justify-center gap-1.5" aria-hidden>
					{Array.from({ length: STEPS + 1 }, (_, i) => (
						<Bar key={i} on={i <= step} current={i === step} />
					))}
				</View>
				<Text className="text-center font-normal text-xs text-muted">
					Step {step + 1} of {STEPS + 1}
				</Text>

				<Animated.View
					key={step}
					entering={FadeInRight.duration(360).easing(EASE_OUT)}
					className="gap-4 pt-3"
				>
					<View className="items-center gap-1.5">
						{ready && (
							<View className="mb-2 size-12 items-center justify-center rounded-xl bg-[#16a34a]/15">
								<Icon name="checkCircle" size={24} color="#16a34a" />
							</View>
						)}
						<Text
							className="text-center font-semibold text-2xl text-foreground"
							style={{ letterSpacing: -0.5 }}
						>
							{title}
						</Text>
						<Text className="text-center font-normal text-sm leading-5 text-muted">
							{lead}
						</Text>
					</View>
					{body}
					{ready ? (
						<View className="gap-2">
							<View className="flex-row items-center justify-between">
								<Button variant="ghost" size="sm" onPress={copyInvite}>
									<Icon name="link" size={15} color={foreground} />
									<Button.Label>Copy invite link</Button.Label>
								</Button>
								<Button
									variant="ghost"
									size="sm"
									onPress={() =>
										Share.share({ message: `Join me on Zadaci: ${inviteLink}` })
									}
								>
									<Icon name="share" size={15} color={foreground} />
									<Button.Label>Share</Button.Label>
								</Button>
							</View>
							<Button size="lg" onPress={() => router.replace("/")}>
								<Button.Label>Open workspace</Button.Label>
								<Icon name="arrowRight" size={16} color={onAccent} />
							</Button>
						</View>
					) : (
						nav
					)}
				</Animated.View>
			</ScrollView>
		</KeyboardAvoidingView>
	);
}

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);

/** One of the website's progress dashes: the current one draws in from the left. */
function Bar({ on, current }: { on: boolean; current: boolean }) {
	const grow = useSharedValue(current ? 0 : 1);
	useEffect(() => {
		if (current)
			grow.value = withTiming(1, { duration: 450, easing: EASE_OUT });
	}, [current, grow]);
	const style = useAnimatedStyle(() => ({
		transform: [{ scaleX: grow.value }],
	}));
	return (
		<Animated.View
			className={`h-[3px] w-7 rounded-full ${on ? "bg-accent" : "bg-border"}`}
			style={[{ transformOrigin: "left" }, style]}
		/>
	);
}

function Grid({ children }: { children: ReactNode }) {
	return <View className="flex-row flex-wrap gap-2.5">{children}</View>;
}

/** A choice card, as the website's onboarding options: icon, name and a line under it. */
function Option({
	checked,
	onPress,
	icon,
	title,
	desc,
	multiple = false,
}: {
	checked: boolean;
	onPress: () => void;
	icon: IconName;
	title: string;
	desc: string;
	multiple?: boolean;
}) {
	const muted = useThemeColor("muted");
	const accent = useThemeColor("accent");
	return (
		<Pressable
			accessibilityRole={multiple ? "checkbox" : "radio"}
			accessibilityState={{ checked }}
			onPress={() => {
				onPress();
				void Haptics.selectionAsync();
			}}
			className={`min-h-[92px] grow basis-[46%] gap-2 rounded-xl border p-3 ${checked ? "border-accent bg-accent/10" : "border-border bg-surface"}`}
		>
			<View className="flex-row items-start justify-between">
				<Icon name={icon} size={18} color={checked ? accent : muted} />
				{checked && <Icon name="tick" size={14} color={accent} />}
			</View>
			<View className="gap-0.5">
				<Text className="font-medium text-[13px] text-foreground">{title}</Text>
				<Text className="font-normal text-[11.5px] leading-4 text-muted">
					{desc}
				</Text>
			</View>
		</Pressable>
	);
}

function Hint({
	tone,
	children,
}: {
	tone: "danger" | "ok" | "muted";
	children: ReactNode;
}) {
	const color =
		tone === "danger"
			? "text-danger"
			: tone === "ok"
				? "text-[#16a34a]"
				: "text-muted";
	return (
		<Text className={`mt-1 font-normal text-xs ${color}`}>{children}</Text>
	);
}

function SlugHint({ slug, status }: { slug: string; status: SlugStatus }) {
	if (status === "checking" || status === "idle")
		return <Hint tone="muted">Checking /w/{slug}…</Hint>;
	return status === "available" ? (
		<Hint tone="ok">/w/{slug} is available</Hint>
	) : (
		<Hint tone="danger">/w/{slug} is taken</Hint>
	);
}

type SlugStatus = "idle" | "checking" | "available" | "taken";

/** Whether the URL is free, asked a moment after typing stops. */
function useSlugStatus(slug: string): SlugStatus {
	const [result, setResult] = useState<{ slug: string; free: boolean }>();
	useEffect(() => {
		if (!slug) return;
		let live = true;
		const id = setTimeout(() => {
			graphql(SLUG_AVAILABLE, { slug })
				.then((d) => live && setResult({ slug, free: d.slugAvailable }))
				.catch(() => {});
		}, 300);
		return () => {
			live = false;
			clearTimeout(id);
		};
	}, [slug]);
	if (!slug) return "idle";
	if (result?.slug !== slug) return "checking";
	return result.free ? "available" : "taken";
}
