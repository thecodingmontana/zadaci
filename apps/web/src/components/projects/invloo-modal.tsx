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
	INVOICE_PREVIEW,
	PROJECT_INVOICES,
} from "@zadaci/shared/graphql/invloo-operations";
import { formatMinor, toMinor } from "@zadaci/shared/lib/money";
import { cn } from "@zadaci/shared/lib/utils";
import { toast } from "#/lib/toast";

// every currency the browser knows, by code, named in the reader's language
const CURRENCIES = Intl.supportedValuesOf("currency");
const currencyName = new Intl.DisplayNames(undefined, { type: "currency" });

const BY = [
	["task", "Per task"],
	["person", "Per person"],
] as const;

/** A project's tracked time as a draft invoice in Invloo (hours × rate). Invloo sends it, never Zadaci. */
export function InvlooModal({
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
	const account = useQuery(INVLOO_ACCOUNT, { skip: !open });
	const connected =
		!!account.data?.invlooAccount && !account.data.invlooAccount.needsReconnect;
	const vars = { slug, projectId };
	const drafts = useQuery(PROJECT_INVOICES, {
		variables: vars,
		skip: !open,
		fetchPolicy: "cache-and-network",
	});
	const spaces = useQuery(INVLOO_WORKSPACES, { skip: !open || !connected });
	const [picked, setPicked] = useState<string | null>(null);
	const workspace = picked ?? spaces.data?.invlooWorkspaces[0]?.slug ?? "";
	const space = spaces.data?.invlooWorkspaces.find((w) => w.slug === workspace);
	const [search, setSearch] = useState("");
	const query = useDeferredValue(search.trim());
	const contacts = useQuery(INVLOO_CONTACTS, {
		variables: { workspace, ...(query && { query }) },
		skip: !workspace,
	});
	const [contactId, setContactId] = useState("");
	// starts with the Invloo workspace's currency until someone picks another
	const [chosen, setChosen] = useState<string | null>(null);
	const code = chosen ?? space?.currency ?? "";
	const [rate, setRate] = useState("");
	const [by, setBy] = useState<"task" | "person">("task");
	const rateMinor = code ? toMinor(rate, code) : null;
	const preview = useQuery(INVOICE_PREVIEW, {
		variables: { ...vars, by, rateMinor: rateMinor ?? 0 },
		skip: !open || !rateMinor,
	});
	const lines = preview.data?.invoicePreview ?? [];
	const total = lines.reduce((sum, l) => sum + l.totalMinor, 0);
	const [create, creating] = useMutation(CREATE_INVLOO_INVOICE, {
		refetchQueries: ["ProjectInvoices", "InvoicePreview"],
	});
	const list = drafts.data?.workspace?.project?.invlooInvoices ?? [];
	const ready = !!(workspace && contactId && rateMinor && lines.length);

	async function submit() {
		if (!rateMinor) return;
		try {
			const res = await create({
				variables: {
					...vars,
					workspace,
					contactId,
					currency: code,
					by,
					rateMinor,
				},
			});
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
			toast.error("Couldn't make the invoice", {
				desc: (err as Error).message,
			});
		}
	}

	return (
		<Modal
			open={open}
			onOpenChange={onOpenChange}
			title="Create invoice in Invloo"
			sub="A draft from this project's tracked time, hours × your rate. You check it and send it from Invloo."
			size="lg"
			busy={creating.loading}
			footer={
				connected && (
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
							className={cn(
								"btn btn-primary",
								creating.loading && "is-loading",
							)}
							disabled={!ready || creating.loading}
							onClick={() => void submit()}
						>
							Create draft
						</button>
					</>
				)
			}
		>
			<div className="modal-b">
				{account.loading && !account.data ? (
					<div
						aria-hidden="true"
						style={{ display: "flex", flexDirection: "column", gap: 12 }}
					>
						<Sk w="100%" h={34} r={8} />
						<Sk w="60%" h={28} r={8} />
						<Sk w="100%" h={34} r={8} />
					</div>
				) : !connected ? (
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
							Connect your Invloo account first. Zadaci makes drafts as you,
							with your role in Invloo.
						</p>
						<button
							type="button"
							className="btn btn-primary"
							onClick={connectInvloo}
						>
							{account.data?.invlooAccount
								? "Reconnect Invloo"
								: "Connect Invloo"}
						</button>
					</div>
				) : (
					<div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
						<div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
							<label className="grow" style={{ minWidth: 180 }}>
								<span className="label">Invloo workspace</span>
								<select
									className="select"
									value={workspace}
									onChange={(e) => {
										setPicked(e.target.value);
										setContactId("");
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
								<span className="label">Contact</span>
								<input
									className="input"
									value={search}
									onChange={(e) => setSearch(e.target.value)}
									placeholder="Search contacts"
								/>
							</label>
						</div>
						<div
							role="radiogroup"
							aria-label="Contact"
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
										aria-checked={contactId === c.id}
										className={cn(
											"btn btn-sm",
											contactId === c.id ? "btn-primary" : "btn-secondary",
										)}
										onClick={() => setContactId(c.id)}
									>
										{c.name}
									</button>
								))
							)}
						</div>
						<div
							className="row"
							style={{ gap: 10, flexWrap: "wrap", alignItems: "end" }}
						>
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
								<span className="label">Rate per hour</span>
								<input
									className="input"
									inputMode="decimal"
									value={rate}
									onChange={(e) => setRate(e.target.value)}
									placeholder="e.g. 3,000"
								/>
							</label>
							<div className="seg" role="radiogroup" aria-label="One line">
								{BY.map(([k, n]) => (
									<button
										key={k}
										type="button"
										role="radio"
										aria-checked={by === k}
										className={by === k ? "on" : ""}
										onClick={() => setBy(k)}
									>
										{n}
									</button>
								))}
							</div>
						</div>
						{rateMinor ? (
							<table className="tbl" style={{ width: "100%", fontSize: 13 }}>
								<thead>
									<tr>
										<th style={{ textAlign: "left" }}>
											{by === "task" ? "Task" : "Person"}
										</th>
										<th style={{ textAlign: "right" }}>Hours</th>
										<th style={{ textAlign: "right" }}>Amount</th>
									</tr>
								</thead>
								<tbody>
									{!preview.data &&
										[0, 1].map((i) => (
											<tr key={i} aria-hidden="true">
												<td>
													<Sk w={160} />
												</td>
												<td style={{ textAlign: "right" }}>
													<Sk w={32} />
												</td>
												<td style={{ textAlign: "right" }}>
													<Sk w={80} />
												</td>
											</tr>
										))}
									{lines.map((l) => (
										<tr key={l.description}>
											<td>{l.description}</td>
											<td style={{ textAlign: "right" }}>{l.quantity}</td>
											<td style={{ textAlign: "right" }}>
												{formatMinor(l.totalMinor, code)}
											</td>
										</tr>
									))}
									{preview.data && lines.length === 0 && (
										<tr>
											<td colSpan={3} className="faint">
												{list.length
													? "All tracked time is already in a draft below."
													: "No tracked time on this project yet."}
											</td>
										</tr>
									)}
								</tbody>
								{lines.length > 0 && (
									<tfoot>
										<tr>
											<th style={{ textAlign: "left" }}>Total</th>
											<th style={{ textAlign: "right" }}>
												{Math.round(
													lines.reduce((h, l) => h + l.quantity, 0) * 100,
												) / 100}
											</th>
											<th style={{ textAlign: "right" }}>
												{formatMinor(total, code)}
											</th>
										</tr>
									</tfoot>
								)}
							</table>
						) : (
							<p className="faint">Enter a rate to see the lines.</p>
						)}
					</div>
				)}
				{list.length > 0 && (
					<div style={{ marginTop: 16 }}>
						<div className="label">Drafts from this project</div>
						<ul style={{ display: "flex", flexDirection: "column", gap: 6 }}>
							{list.map((d) => (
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
									<span className="faint">{d.hours} h</span>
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
