import { useMutation, useQuery } from "@apollo/client/react";
import { useDeferredValue, useState } from "react";
import { InvlooLogo } from "#/components/invloo-logo";
import { Modal } from "#/components/q/modal";
import { Sk } from "#/components/tasks/skeletons";
import { connectInvloo } from "#/components/settings/invloo-account";
import {
	CREATE_INVLOO_INVOICE,
	INVLOO_ACCOUNT,
	INVLOO_CONTACTS,
	INVLOO_WORKSPACES,
	PROJECT_BILLING,
	SET_PROJECT_BILLING,
} from "@zadaci/shared/graphql/invloo-operations";
import { currencyDigits, formatMinor, toMinor } from "@zadaci/shared/lib/money";
import { cn } from "@zadaci/shared/lib/utils";
import { toast } from "#/lib/toast";

// every currency the browser knows, by code, named in the reader's language
const CURRENCIES = Intl.supportedValuesOf("currency");
const currencyName = new Intl.DisplayNames(undefined, { type: "currency" });

/** Invloo's account and whether this server has Invloo turned on. */
function useInvloo(skip = false) {
	const account = useQuery(INVLOO_ACCOUNT, { skip });
	return {
		loading: account.loading && !account.data,
		on: !!account.data?.invlooReady,
		connected:
			!!account.data?.invlooAccount &&
			!account.data.invlooAccount.needsReconnect,
		known: !!account.data?.invlooAccount,
	};
}

function ConnectFirst({ again }: { again: boolean }) {
	return (
		<div
			style={{
				display: "flex",
				flexDirection: "column",
				alignItems: "center",
				gap: 10,
				padding: "16px 0 8px",
				textAlign: "center",
			}}
		>
			<InvlooLogo className="size-10" />
			<p className="muted" style={{ maxWidth: 340, margin: 0 }}>
				Connect your Invloo account first. Zadaci makes drafts as you, with your
				role in Invloo.
			</p>
			<button type="button" className="btn btn-primary" onClick={connectInvloo}>
				{again ? "Reconnect Invloo" : "Connect Invloo"}
			</button>
		</div>
	);
}

/** Link a project to an Invloo client once: workspace, client, currency and hourly rate. */
export function BillingModal({
	slug,
	projectId,
	open,
	onOpenChange,
}: {
	slug: string;
	projectId: string;
	open: boolean;
	onOpenChange: (open: boolean) => void;
}) {
	const invloo = useInvloo(!open);
	const vars = { slug, projectId };
	const billing = useQuery(PROJECT_BILLING, {
		variables: vars,
		skip: !open,
		fetchPolicy: "cache-and-network",
	});
	const setup = billing.data?.projectBilling.setup ?? null;
	const spaces = useQuery(INVLOO_WORKSPACES, {
		skip: !open || !invloo.connected,
	});
	// each field starts from the saved setup until someone changes it
	const [picked, setPicked] = useState<string | null>(null);
	const workspace =
		picked ?? setup?.workspace ?? spaces.data?.invlooWorkspaces[0]?.slug ?? "";
	const space = spaces.data?.invlooWorkspaces.find((w) => w.slug === workspace);
	const sameSpace = setup?.workspace === workspace;
	const [search, setSearch] = useState("");
	const query = useDeferredValue(search.trim());
	const contacts = useQuery(INVLOO_CONTACTS, {
		variables: { workspace, ...(query && { query }) },
		skip: !workspace || !invloo.connected,
	});
	const [client, setClient] = useState<{ id: string; name: string } | null>(
		null,
	);
	const contact =
		client ??
		(setup && sameSpace
			? { id: setup.contactId, name: setup.contactName }
			: null);
	const [chosen, setChosen] = useState<string | null>(null);
	const code =
		chosen ?? (sameSpace ? setup?.currency : null) ?? space?.currency ?? "";
	const [rate, setRate] = useState<string | null>(null);
	const rateText =
		rate ??
		(setup?.rateMinor
			? String(setup.rateMinor / 10 ** currencyDigits(setup.currency))
			: "");
	const rateMinor = code ? toMinor(rateText, code) : null;
	const [save, saving] = useMutation(SET_PROJECT_BILLING, {
		refetchQueries: ["ProjectBilling"],
	});
	const ready = !!(workspace && contact && code && rateMinor);
	const invoices = billing.data?.projectBilling.invoices ?? [];

	async function submit() {
		if (!ready || !contact || !rateMinor) return;
		try {
			await save({
				variables: {
					...vars,
					workspace,
					contactId: contact.id,
					contactName: contact.name,
					currency: code,
					rateMinor,
				},
			});
			toast.success("Billing saved", {
				desc: "The project shows Ready to invoice when there's time to bill.",
			});
			onOpenChange(false);
		} catch (err) {
			toast.error("Couldn't save billing", { desc: (err as Error).message });
		}
	}

	return (
		<Modal
			open={open}
			onOpenChange={onOpenChange}
			title="Billing"
			sub="Link this project to an Invloo client once. Drafts are made in Invloo, and you send them from there."
			size="lg"
			busy={saving.loading}
			footer={
				invloo.connected && (
					<>
						<span className="sp" />
						<button
							type="button"
							className="btn btn-secondary"
							onClick={() => onOpenChange(false)}
						>
							Close
						</button>
						<button
							type="button"
							className={cn("btn btn-primary", saving.loading && "is-loading")}
							disabled={!ready || saving.loading}
							onClick={() => void submit()}
						>
							Save
						</button>
					</>
				)
			}
		>
			<div className="modal-b">
				{invloo.loading ? (
					<div
						aria-hidden="true"
						style={{ display: "flex", flexDirection: "column", gap: 12 }}
					>
						<Sk w="100%" h={34} r={8} />
						<Sk w="60%" h={28} r={8} />
						<Sk w="100%" h={34} r={8} />
					</div>
				) : !invloo.connected ? (
					<ConnectFirst again={invloo.known} />
				) : (
					<>
						<div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
							<label className="grow" style={{ minWidth: 180 }}>
								<span className="label">Invloo workspace</span>
								<select
									className="select"
									value={workspace}
									onChange={(e) => {
										setPicked(e.target.value);
										setClient(null);
										setChosen(null);
									}}
									disabled={!spaces.data}
								>
									{(spaces.data?.invlooWorkspaces ?? []).map((w) => (
										<option key={w.slug} value={w.slug}>
											{w.name}
										</option>
									))}
								</select>
							</label>
							<label className="grow" style={{ minWidth: 180 }}>
								<span className="label">Client</span>
								<input
									className="input"
									value={search}
									onChange={(e) => setSearch(e.target.value)}
									placeholder="Search Invloo contacts"
								/>
							</label>
						</div>
						<div
							role="radiogroup"
							aria-label="Client"
							className="row"
							style={{ gap: 6, flexWrap: "wrap" }}
						>
							{contacts.loading && !contacts.data ? (
								<span className="row" style={{ gap: 6 }} aria-hidden="true">
									<Sk w={92} h={26} r={8} />
									<Sk w={120} h={26} r={8} />
									<Sk w={80} h={26} r={8} />
								</span>
							) : (contacts.data?.invlooContacts ?? []).length === 0 ? (
								<span className="faint">
									No contacts match. Add them in Invloo.
								</span>
							) : (
								contacts.data?.invlooContacts.map((c) => (
									<button
										key={c.id}
										type="button"
										role="radio"
										aria-checked={contact?.id === c.id}
										className={cn(
											"btn btn-sm",
											contact?.id === c.id ? "btn-primary" : "btn-secondary",
										)}
										onClick={() => setClient(c)}
									>
										{c.name}
									</button>
								))
							)}
						</div>
						<div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
							<label style={{ width: 120 }}>
								<span className="label">Currency</span>
								<select
									className="select"
									value={code}
									onChange={(e) => setChosen(e.target.value)}
								>
									{!code && <option value="">Pick one</option>}
									{CURRENCIES.map((c) => (
										<option key={c} value={c} title={currencyName.of(c)}>
											{c}
										</option>
									))}
								</select>
							</label>
							<label className="grow" style={{ minWidth: 140 }}>
								<span className="label">Hourly rate</span>
								<input
									className="input"
									inputMode="decimal"
									value={rateText}
									onChange={(e) => setRate(e.target.value)}
									placeholder="e.g. 3,000"
								/>
							</label>
						</div>
						<p className="faint" style={{ margin: 0 }}>
							Billed by the hour: one line per task, tracked hours × this rate.
							Invloo picks the invoice design.
						</p>
					</>
				)}
				{invoices.length > 0 && (
					<div style={{ marginTop: 8 }}>
						<div className="label">Invoices from this project</div>
						<ul style={{ display: "flex", flexDirection: "column", gap: 6 }}>
							{invoices.map((d) => (
								<li key={d.id} className="row" style={{ gap: 8 }}>
									<InvlooLogo className="size-4 shrink-0" />
									<a
										href={d.link}
										target="_blank"
										rel="noopener noreferrer"
										className="grow trunc"
									>
										{d.number ?? "Invoice"}
									</a>
									<span className="faint">
										{d.hours} h · {formatMinor(d.totalMinor, d.currency)}
									</span>
									{d.status && (
										<span
											className="faint"
											style={{ textTransform: "capitalize" }}
										>
											{d.status}
										</span>
									)}
								</li>
							))}
						</ul>
					</div>
				)}
			</div>
		</Modal>
	);
}

/** "Ready to invoice: 13.75 h, KES 41,250.00" on the project, for editors. Nothing is
 *  invoiced on its own: the draft is made when someone clicks, as them, in Invloo. */
export function ReadyToInvoice({
	slug,
	projectId,
}: {
	slug: string;
	projectId: string;
}) {
	const invloo = useInvloo();
	const vars = { slug, projectId };
	const billing = useQuery(PROJECT_BILLING, {
		variables: vars,
		skip: !invloo.on,
		fetchPolicy: "cache-and-network",
	});
	const [lines, setLines] = useState(false);
	const [create, creating] = useMutation(CREATE_INVLOO_INVOICE, {
		refetchQueries: ["ProjectBilling"],
	});
	const b = billing.data?.projectBilling;
	if (!b?.setup) return null;
	const latest = b.invoices[0];
	if (!b.ready && !latest) return null;

	async function make() {
		try {
			const res = await create({ variables: vars });
			const link = res.data?.createInvlooInvoice.link;
			toast.success("Draft invoice made in Invloo", {
				desc: "Check it and send it from Invloo.",
				...(link && {
					action: {
						label: "Open",
						onClick: () => window.open(link, "_blank", "noopener"),
					},
				}),
			});
		} catch (err) {
			// Invloo's own words, e.g. "Your Invloo role can't create invoices. Ask an owner or admin."
			toast.error("Couldn't make the draft", { desc: (err as Error).message });
		}
	}

	return (
		<div className="alert" style={{ alignItems: "center", flexWrap: "wrap" }}>
			<InvlooLogo className="size-5 shrink-0" />
			{b.ready ? (
				<>
					<div className="grow" style={{ minWidth: 200 }}>
						<b>
							Ready to invoice: {b.ready.label},{" "}
							{formatMinor(b.ready.totalMinor, b.ready.currency)}
						</b>{" "}
						<span className="faint">for {b.setup.contactName}</span>
						{b.alreadyInvoicedMinor > 0 && (
							<div className="faint">
								Already invoiced on this project:{" "}
								{formatMinor(b.alreadyInvoicedMinor, b.setup.currency)}
							</div>
						)}
						{lines && (
							<ul style={{ margin: "6px 0 0", paddingLeft: 16 }}>
								{b.ready.lines.map((l) => (
									<li key={l.description}>
										{l.description}: {l.quantity} h,{" "}
										{formatMinor(l.totalMinor, b.ready?.currency ?? "")}
									</li>
								))}
							</ul>
						)}
					</div>
					<button
						type="button"
						className="btn btn-ghost btn-sm"
						aria-expanded={lines}
						onClick={() => setLines(!lines)}
					>
						{lines ? "Hide lines" : "See lines"}
					</button>
					{invloo.connected ? (
						<button
							type="button"
							className={cn(
								"btn btn-primary btn-sm",
								creating.loading && "is-loading",
							)}
							disabled={creating.loading}
							onClick={() => void make()}
						>
							Create draft in Invloo
						</button>
					) : (
						<button
							type="button"
							className="btn btn-primary btn-sm"
							onClick={connectInvloo}
						>
							Connect Invloo
						</button>
					)}
				</>
			) : (
				latest && (
					<>
						<span className="grow">
							{latest.number ?? "Invoice"}
							{latest.status && (
								<span style={{ textTransform: "capitalize" }}>
									{" "}
									· {latest.status}
								</span>
							)}
							<span className="faint">
								{" "}
								· {latest.hours} h,{" "}
								{formatMinor(latest.totalMinor, latest.currency)}
							</span>
						</span>
						<a
							className="btn btn-secondary btn-sm"
							href={latest.link}
							target="_blank"
							rel="noopener noreferrer"
						>
							Open in Invloo
						</a>
					</>
				)
			)}
		</div>
	);
}
