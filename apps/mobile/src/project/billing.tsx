import * as WebBrowser from "expo-web-browser";
import { Button, Spinner, useThemeColor } from "heroui-native";
import { useState } from "react";
import {
	Modal,
	ScrollView,
	Text,
	TextInput,
	useWindowDimensions,
	View,
} from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import {
	CREATE_INVLOO_INVOICE,
	INVLOO_ACCOUNT,
	INVLOO_CONTACTS,
	INVLOO_WORKSPACES,
	PROJECT_BILLING,
	type ProjectBilling,
	SET_PROJECT_BILLING,
} from "@zadaci/shared/graphql/invloo-operations";
import {
	currencyDigits,
	formatMinor,
	INVLOO_CURRENCIES,
	invlooCurrency,
	toMinor,
} from "@zadaci/shared/lib/money";
import { toast } from "@zadaci/shared/lib/toast";
import { InvlooLogo } from "@/invloo-logo";
import { graphql } from "@/lib/api";
import { connectInvloo } from "@/lib/invloo";
import { useQuery } from "@/lib/query";
import { SkeletonRows } from "@/workspace/parts";
import { Sheet } from "@/workspace/sheet";
import { Icon, type IconName } from "@/icons";

// the website's flag class (icon-[circle-flags--ke]) as the app's icon name (circle-flags:ke)
const flagIcon = (cls: string) =>
	cls.slice(6, -1).replace("--", ":") as IconName;
import { noOutline, PickPill, PillText, useQ } from "@/workspace/task-bits";

// Project ⋯ → Billing, as the website's window (components/projects/billing.tsx): the project
// linked once to an Invloo client, what's ready to bill, and its invoices. Nothing is invoiced on
// its own: the draft is made when someone taps, as them, in Invloo, which sends it.

const field =
	"h-11 flex-row items-center gap-2 rounded-lg border border-border bg-surface px-3";
const input =
	"h-11 rounded-lg border border-border bg-surface px-3 font-normal text-sm text-foreground";

/** A request that failed with nothing saved to show: what went wrong, and Retry. */
function Failed({ error, retry }: { error: string; retry: () => unknown }) {
	return (
		<View className="items-start gap-2 py-2">
			<Text className="font-normal text-sm text-danger">{error}</Text>
			<Button size="sm" variant="secondary" onPress={() => void retry()}>
				<Button.Label>Retry</Button.Label>
			</Button>
		</View>
	);
}

/** Link the project to an Invloo client: workspace, client, currency and hourly rate. */
function SetupForm({
	setup,
	onCancel,
	onSave,
}: {
	setup: ProjectBilling | null;
	onCancel?: () => void;
	/** shows at once and settles when the server has it; rejects (put back) if it refuses */
	onSave: (setup: ProjectBilling) => Promise<unknown>;
}) {
	const q = useQ();
	const onAccent = useThemeColor("accent-foreground");
	const { width: screenW } = useWindowDimensions();
	const spaces = useQuery(INVLOO_WORKSPACES, {});
	const list = spaces.data?.invlooWorkspaces ?? [];
	// each field starts from the saved setup until someone changes it
	const [picked, setPicked] = useState<string | null>(null);
	const workspace = picked ?? setup?.workspace ?? list[0]?.slug ?? "";
	const space = list.find((w) => w.slug === workspace);
	const sameSpace = setup?.workspace === workspace;
	const [search, setSearch] = useState("");
	const query = search.trim();
	const contacts = useQuery(
		INVLOO_CONTACTS,
		workspace ? { workspace, ...(query && { query }) } : null,
	);
	const [client, setClient] = useState<{ id: string; name: string } | null>(
		null,
	);
	const contact =
		client ??
		(setup && sameSpace
			? { id: setup.contactId, name: setup.contactName }
			: null);
	const [typed, setTyped] = useState<string | null>(null);
	const code =
		typed ??
		(sameSpace ? setup?.currency : null) ??
		invlooCurrency(space?.currency)?.code ??
		"";
	const currency = invlooCurrency(code);
	const [rate, setRate] = useState<string | null>(null);
	const rateText =
		rate ??
		(setup?.rateMinor
			? String(setup.rateMinor / 10 ** currencyDigits(setup.currency))
			: "");
	const okCode = /^[A-Z]{3}$/.test(code);
	const rateMinor = okCode ? toMinor(rateText, code) : null;
	const [busy, setBusy] = useState(false);

	const save = async () => {
		if (busy) return;
		if (!workspace || !contact || !okCode || !rateMinor)
			return toast.error("Pick a client and enter an hourly rate");
		setBusy(true);
		try {
			await onSave({
				workspace,
				contactId: contact.id,
				contactName: contact.name,
				currency: code,
				method: setup?.method ?? "hourly",
				rateMinor,
			});
		} catch (e) {
			toast.error("Couldn't save billing", { desc: (e as Error).message });
		} finally {
			setBusy(false);
		}
	};

	const choice = (name: string | null, empty: string) => (
		<>
			<PillText empty={!name}>{name ?? empty}</PillText>
			<View className="flex-1" />
			<Icon name="solar:alt-arrow-down-linear" size={14} color={q.text3} />
		</>
	);
	const label = (t: string) => (
		<Text className="font-medium text-sm text-foreground">{t}</Text>
	);
	const found = contacts.data?.invlooContacts;

	return (
		<View className="gap-4">
			{spaces.error && !spaces.data && (
				<Failed error={spaces.error} retry={spaces.reload} />
			)}
			<View className="gap-2">
				{label("Invloo workspace")}
				<PickPill
					label="Invloo workspace"
					className={field}
					width={screenW - 32}
					pill={choice(space?.name ?? null, "Choose a workspace…")}
					search="Search workspaces…"
					items={list.map((w) => ({
						id: w.slug,
						name: w.name,
						on: w.slug === workspace,
					}))}
					onPick={(slug) => {
						setPicked(slug);
						setClient(null);
						setTyped(null);
					}}
				/>
			</View>
			<View className="gap-2">
				{label("Client")}
				<PickPill
					label="Client"
					className={field}
					width={screenW - 32}
					pill={choice(contact?.name ?? null, "Choose a client…")}
					search="Search Invloo contacts…"
					onSearch={setSearch}
					items={(found ?? []).map((c) => ({
						id: c.id,
						name: c.name,
						on: contact?.id === c.id,
					}))}
					onPick={(id) => {
						const c = found?.find((x) => x.id === id);
						if (c) setClient(c);
					}}
				/>
				{contacts.error && !found && (
					<Failed error={contacts.error} retry={contacts.reload} />
				)}
				{workspace && found?.length === 0 && !query && (
					<Text className="font-normal text-xs" style={{ color: q.text3 }}>
						No contacts in this workspace yet. Add them in Invloo.
					</Text>
				)}
			</View>
			<View className="flex-row gap-3">
				<View className="w-32 gap-2">
					{label("Currency")}
					<PickPill
						label="Currency"
						className={field}
						width={screenW - 32}
						pill={
							<View className="flex-1 flex-row items-center gap-2">
								{currency && <Icon name={flagIcon(currency.icon)} size={16} />}
								{choice(currency?.code ?? null, "Pick")}
							</View>
						}
						search="Search currencies…"
						items={INVLOO_CURRENCIES.map((c) => ({
							id: c.code,
							name: `${c.code} · ${c.name}`,
							icon: <Icon name={flagIcon(c.icon)} size={16} />,
							on: c.code === code,
						}))}
						onPick={setTyped}
					/>
				</View>
				<View className="flex-1 gap-2">
					{label("Hourly rate")}
					<TextInput
						accessibilityLabel="Hourly rate"
						value={rateText}
						onChangeText={setRate}
						placeholder="3,000"
						placeholderTextColor={q.text3}
						keyboardType="decimal-pad"
						style={noOutline}
						className={input}
					/>
				</View>
			</View>
			<Text
				className="font-normal text-xs leading-4"
				style={{ color: q.text3 }}
			>
				One line per task: tracked hours × this rate. Invloo picks the invoice
				design.
			</Text>
			<View className="flex-row justify-end gap-2">
				{onCancel && (
					<Button size="md" variant="secondary" onPress={onCancel}>
						<Button.Label>Cancel</Button.Label>
					</Button>
				)}
				<Button size="md" onPress={() => void save()} isDisabled={busy}>
					{busy ? (
						<Spinner color={onAccent} />
					) : (
						<Button.Label>Save</Button.Label>
					)}
				</Button>
			</View>
		</View>
	);
}

export function BillingSheet({
	slug,
	projectId,
	onClose,
}: {
	slug: string;
	projectId: string;
	onClose: () => void;
}) {
	const q = useQ();
	const onAccent = useThemeColor("accent-foreground");
	const accent = useThemeColor("accent");
	const vars = { slug, projectId };
	const account = useQuery(INVLOO_ACCOUNT, {});
	const connected =
		!!account.data?.invlooAccount && !account.data.invlooAccount.needsReconnect;
	const billing = useQuery(PROJECT_BILLING, connected ? vars : null);
	const b = billing.data?.projectBilling;
	const setup = b?.setup ?? null;
	const [editing, setEditing] = useState(false);
	const [creating, setCreating] = useState(false);
	const form = connected && b && (!setup || editing);
	const status: Record<string, string> = {
		sent: accent,
		paid: q.green,
		overdue: q.red,
	};

	const make = async () => {
		if (creating) return;
		setCreating(true);
		try {
			let link = "";
			// settles once Invloo has the draft; the list's refresh after it never reads as a failure
			await billing.change(() =>
				graphql(CREATE_INVLOO_INVOICE, vars).then((r) => {
					link = r.createInvlooInvoice.link;
				}),
			);
			toast.success("Draft made in Invloo", {
				desc: "Check it and send it from Invloo.",
				action: {
					label: "Open",
					onClick: () => void WebBrowser.openBrowserAsync(link),
				},
			});
		} catch (e) {
			// Invloo's own words, e.g. "Your Invloo role can't create invoices. Ask an owner or admin."
			toast.error("Couldn't make the draft", { desc: (e as Error).message });
		} finally {
			setCreating(false);
		}
	};

	const faint = (t: string) => (
		<Text className="font-normal text-sm leading-5" style={{ color: q.text3 }}>
			{t}
		</Text>
	);
	const heading = (t: string) => (
		<Text className="font-medium text-xs uppercase" style={{ color: q.text3 }}>
			{t}
		</Text>
	);
	const money = (minor: number, currency: string) => (
		<Text
			className="font-normal text-sm text-foreground"
			style={{ fontVariant: ["tabular-nums"] }}
		>
			{formatMinor(minor, currency)}
		</Text>
	);

	const body = () => {
		if (account.error && !account.data)
			return <Failed error={account.error} retry={account.reload} />;
		if (connected && billing.error && !b)
			return <Failed error={billing.error} retry={billing.reload} />;
		if (!account.data || (connected && !b)) return <SkeletonRows rows={3} />;
		if (!connected)
			return (
				<View className="items-center gap-3 py-4">
					<InvlooLogo size={40} />
					<Text
						className="max-w-80 text-center font-normal text-sm leading-5"
						style={{ color: q.text2 }}
					>
						Connect your Invloo account to bill this project. Drafts are made as
						you, with your role in Invloo.
					</Text>
					<Button
						size="md"
						onPress={() => void connectInvloo().then(() => account.reload())}
					>
						<Button.Label>
							{account.data.invlooAccount
								? "Reconnect Invloo"
								: "Connect Invloo"}
						</Button.Label>
					</Button>
				</View>
			);
		if (form)
			return (
				<SetupForm
					setup={setup}
					onCancel={setup ? () => setEditing(false) : undefined}
					onSave={(next) =>
						billing
							.change(
								() =>
									graphql(SET_PROJECT_BILLING, {
										...vars,
										workspace: next.workspace,
										contactId: next.contactId,
										contactName: next.contactName,
										currency: next.currency,
										rateMinor: next.rateMinor ?? 0,
									}),
								(d) => {
									d.projectBilling.setup = next;
								},
							)
							.then(() => setEditing(false))
					}
				/>
			);
		if (!b || !setup) return null;
		return (
			<View className="gap-5">
				<View className="flex-row items-center gap-2.5">
					<InvlooLogo size={32} />
					<View className="min-w-0 flex-1">
						<Text
							numberOfLines={1}
							className="font-medium text-[15px] text-foreground"
						>
							{setup.contactName}
						</Text>
						<Text className="font-normal text-xs" style={{ color: q.text3 }}>
							{setup.rateMinor
								? `${formatMinor(setup.rateMinor, setup.currency)} an hour`
								: setup.currency}
						</Text>
					</View>
					<Button size="sm" variant="ghost" onPress={() => setEditing(true)}>
						<Button.Label>Edit</Button.Label>
					</Button>
				</View>
				<View className="gap-2">
					{heading("Ready to invoice")}
					{b.ready ? (
						<>
							<View className="flex-row items-baseline gap-2">
								<Text
									className="font-semibold text-[22px] text-foreground"
									style={{ fontVariant: ["tabular-nums"] }}
								>
									{formatMinor(b.ready.totalMinor, b.ready.currency)}
								</Text>
								{faint(
									`${Math.round(b.ready.lines.reduce((s, l) => s + l.quantity, 0) * 100) / 100} h`,
								)}
							</View>
							<View>
								{b.ready.lines.map((l) => (
									<View
										key={l.description}
										className="flex-row items-center gap-3 border-t border-border py-2.5"
									>
										<Text
											numberOfLines={2}
											className="flex-1 font-normal text-sm text-foreground"
										>
											{l.description}
										</Text>
										<Text
											className="font-normal text-sm"
											style={{ color: q.text3, fontVariant: ["tabular-nums"] }}
										>
											{l.quantity} h
										</Text>
										{money(l.totalMinor, b.ready?.currency ?? setup.currency)}
									</View>
								))}
							</View>
						</>
					) : (
						faint(
							"Nothing new to bill. Tracked time shows here once it's stopped.",
						)
					)}
					{b.alreadyInvoicedMinor > 0 &&
						faint(
							`Already invoiced on this project: ${formatMinor(b.alreadyInvoicedMinor, setup.currency)}`,
						)}
				</View>
				{b.invoices.length > 0 && (
					<View className="gap-2">
						{heading("Invoices")}
						{b.invoices.map((d) => (
							<View
								key={d.id}
								className="min-h-9 flex-row items-center gap-2.5"
							>
								<Text
									accessibilityRole="link"
									onPress={() => void WebBrowser.openBrowserAsync(d.link)}
									className="font-medium text-sm text-foreground"
									style={{ textDecorationLine: "underline" }}
								>
									{d.number ?? "Invoice"}
								</Text>
								<Text
									className="flex-1 font-normal text-sm"
									style={{ color: q.text3 }}
								>
									{d.hours} h
								</Text>
								{money(d.totalMinor, d.currency)}
								{d.status && (
									<Text
										className="rounded-md px-1.5 py-0.5 font-medium text-xs capitalize"
										style={{
											color: status[d.status] ?? q.text2,
											backgroundColor: q.surface2,
										}}
									>
										{d.status}
									</Text>
								)}
							</View>
						))}
					</View>
				)}
			</View>
		);
	};

	return (
		<Modal transparent animationType="none" onRequestClose={onClose}>
			<GestureHandlerRootView style={{ flex: 1 }}>
				<Sheet
					title="Billing"
					busy={creating}
					onClose={onClose}
					footer={
						connected &&
						b &&
						!form && (
							<Button
								size="md"
								onPress={() => void make()}
								isDisabled={!b.ready || creating}
							>
								{creating ? (
									<Spinner color={onAccent} />
								) : (
									<Button.Label>Create draft in Invloo</Button.Label>
								)}
							</Button>
						)
					}
				>
					<ScrollView
						keyboardShouldPersistTaps="handled"
						contentContainerClassName="gap-4 px-4 pb-4"
					>
						{faint(
							setup && !editing
								? "Billed by the hour through Invloo. You send the invoices from there."
								: "Link this project to an Invloo client once.",
						)}
						{body()}
					</ScrollView>
				</Sheet>
			</GestureHandlerRootView>
		</Modal>
	);
}
