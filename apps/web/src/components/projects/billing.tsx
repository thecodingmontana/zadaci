import { useMutation, useQuery } from "@apollo/client/react";
import { useDeferredValue, useState } from "react";
import { InvlooLogo } from "#/components/invloo-logo";
import { Modal } from "#/components/q/modal";
import { Sk } from "#/components/tasks/skeletons";
import { Button } from "#/components/ui/button";
import {
	Command,
	CommandEmpty,
	CommandGroup,
	CommandInput,
	CommandItem,
	CommandList,
} from "#/components/ui/command";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "#/components/ui/popover";
import { connectInvloo } from "#/components/settings/invloo-account";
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
import { cn } from "@zadaci/shared/lib/utils";
import { toast } from "#/lib/toast";

// Project ⋯ → Billing: the project linked once to an Invloo client, what's ready to bill, and its
// invoices. Nothing is invoiced on its own: the draft is made when someone clicks, as them, in
// Invloo, which sends it (and picks its design).

// the currencies Invloo invoices in, with their flags
const CURRENCIES = INVLOO_CURRENCIES.map((c) => ({
	id: c.code,
	name: `${c.code} · ${c.name}`,
	icon: c.icon,
}));

const STATUS: Record<string, string> = {
	sent: "accent",
	paid: "green",
	overdue: "red",
};

/** A request that failed with nothing to show: what went wrong, and Retry. */
function Failed({ error, retry }: { error: Error; retry: () => unknown }) {
	return (
		<div className="alert danger row" style={{ gap: 10 }}>
			<span className="grow">{error.message}</span>
			<button
				type="button"
				className="btn btn-secondary btn-sm"
				onClick={() => void retry()}
			>
				Retry
			</button>
		</div>
	);
}

/** A field that opens a searchable list (the GitHub repo picker's look). `search` hands the typed
 * text to the server instead of filtering here. */
function Pick({
	id,
	label,
	chosen,
	placeholder,
	searchPlaceholder,
	loading,
	empty,
	items,
	on,
	onPick,
	search,
	disabled,
	failed,
}: {
	id: string;
	label: string;
	chosen: string | undefined;
	placeholder: string;
	searchPlaceholder: string;
	loading: boolean;
	empty: string;
	items: { id: string; name: string; icon?: string }[];
	on: string | undefined;
	onPick: (id: string) => void;
	search?: { value: string; onChange: (q: string) => void };
	disabled?: boolean;
	/** the list's request failed: said in the list, with Retry, not "no matches" */
	failed?: { error: Error; retry: () => unknown } | null;
}) {
	const [open, setOpen] = useState(false);
	const chosenIcon = items.find((it) => it.id === on)?.icon;
	return (
		<div>
			<span className="label" id={`${id}-l`}>
				{label}
			</span>
			<Popover open={open} onOpenChange={setOpen}>
				<PopoverTrigger asChild>
					<Button
						type="button"
						variant="outline"
						// oxlint-disable-next-line jsx-a11y/role-has-required-aria-props -- Radix's trigger adds aria-controls
						role="combobox"
						aria-expanded={open}
						aria-labelledby={`${id}-l`}
						className="w-full justify-start font-normal"
						disabled={disabled}
					>
						{chosen && chosenIcon && (
							<span
								className={cn(chosenIcon, "size-4 shrink-0")}
								aria-hidden="true"
							/>
						)}
						<span
							className={cn(
								"grow truncate text-left",
								!chosen && "text-muted-foreground",
							)}
						>
							{chosen ?? placeholder}
						</span>
						<span
							className="icon-[solar--alt-arrow-down-linear] size-3.5 opacity-50"
							aria-hidden="true"
						/>
					</Button>
				</PopoverTrigger>
				<PopoverContent
					className="w-(--radix-popover-trigger-width) min-w-60 p-0"
					align="start"
				>
					<Command shouldFilter={!search}>
						<CommandInput
							placeholder={searchPlaceholder}
							{...(search && {
								value: search.value,
								onValueChange: search.onChange,
							})}
						/>
						<CommandList>
							{failed ? (
								<div style={{ padding: 8 }}>
									<Failed error={failed.error} retry={failed.retry} />
								</div>
							) : loading ? (
								<div style={{ display: "grid", gap: 6, padding: 8 }}>
									<Sk w="70%" h={18} r={6} />
									<Sk w="50%" h={18} r={6} />
								</div>
							) : (
								<CommandEmpty>{empty}</CommandEmpty>
							)}
							<CommandGroup>
								{items.map((it) => (
									<CommandItem
										key={it.id}
										value={search ? it.id : `${it.name} ${it.id}`}
										onSelect={() => {
											onPick(it.id);
											setOpen(false);
										}}
									>
										{it.icon && (
											<span
												className={cn(it.icon, "size-4 shrink-0")}
												aria-hidden="true"
											/>
										)}
										<span className="grow truncate">{it.name}</span>
										{on === it.id && (
											<span
												className="icon-[solar--check-read-linear] size-4"
												aria-hidden="true"
											/>
										)}
									</CommandItem>
								))}
							</CommandGroup>
						</CommandList>
					</Command>
				</PopoverContent>
			</Popover>
		</div>
	);
}

/** Link the project to an Invloo client: workspace, client, currency and hourly rate. */
function SetupForm({
	setup,
	onSave,
	saving,
	formId,
}: {
	setup: ProjectBilling | null;
	/** rejects with the server's reason */
	onSave: (
		next: Omit<ProjectBilling, "method"> & { rateMinor: number },
	) => Promise<unknown>;
	saving: boolean;
	formId: string;
}) {
	const spaces = useQuery(INVLOO_WORKSPACES);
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
		skip: !workspace,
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
		chosen ??
		(sameSpace ? setup?.currency : null) ??
		invlooCurrency(space?.currency)?.code ??
		"";
	const [rate, setRate] = useState<string | null>(null);
	const rateText =
		rate ??
		(setup?.rateMinor
			? String(setup.rateMinor / 10 ** currencyDigits(setup.currency))
			: "");
	const rateMinor = code ? toMinor(rateText, code) : null;
	async function submit(e: React.FormEvent) {
		e.preventDefault();
		// one save at a time: a second one landing first would be overwritten by the first
		if (saving) return;
		if (!workspace || !contact || !code || !rateMinor)
			return toast.error("Pick a client and enter an hourly rate");
		try {
			await onSave({
				workspace,
				contactId: contact.id,
				contactName: contact.name,
				currency: code,
				rateMinor,
			});
		} catch (err) {
			toast.error("Couldn't save billing", { desc: (err as Error).message });
		}
	}

	return (
		<form
			id={formId}
			onSubmit={(e) => void submit(e)}
			style={{ display: "flex", flexDirection: "column", gap: 14 }}
		>
			<Pick
				id="billing-workspace"
				label="Invloo workspace"
				chosen={space?.name}
				placeholder="Choose a workspace…"
				searchPlaceholder="Search workspaces…"
				loading={!spaces.data}
				failed={
					spaces.error && !spaces.data
						? { error: spaces.error, retry: spaces.refetch }
						: null
				}
				empty="No workspaces match."
				items={(spaces.data?.invlooWorkspaces ?? []).map((w) => ({
					id: w.slug,
					name: w.name,
				}))}
				on={workspace}
				onPick={(slug) => {
					setPicked(slug);
					setClient(null);
					setChosen(null);
				}}
			/>
			<Pick
				id="billing-client"
				label="Client"
				chosen={contact?.name}
				placeholder="Choose a client…"
				searchPlaceholder="Search Invloo contacts…"
				loading={contacts.loading && !contacts.data}
				failed={
					contacts.error && !contacts.data
						? { error: contacts.error, retry: contacts.refetch }
						: null
				}
				empty="No contacts match. Add them in Invloo."
				items={contacts.data?.invlooContacts ?? []}
				on={contact?.id}
				onPick={(id) => {
					const c = contacts.data?.invlooContacts.find((x) => x.id === id);
					if (c) setClient(c);
				}}
				// Invloo searches its contacts, so the list isn't filtered again here
				search={{ value: search, onChange: setSearch }}
				disabled={!workspace}
			/>
			<div className="row" style={{ gap: 10 }}>
				<div style={{ width: 150 }}>
					<Pick
						id="billing-currency"
						label="Currency"
						chosen={invlooCurrency(code)?.code}
						placeholder="Pick one"
						searchPlaceholder="Search currencies…"
						loading={false}
						empty="Invloo doesn't invoice in that one."
						items={CURRENCIES}
						on={code}
						onPick={setChosen}
					/>
				</div>
				<label className="grow">
					<span className="label">Hourly rate</span>
					<input
						className="input"
						inputMode="decimal"
						value={rateText}
						onChange={(e) => setRate(e.target.value)}
						placeholder="3,000"
					/>
				</label>
			</div>
			<p className="faint" style={{ margin: 0, fontSize: 12.5 }}>
				One line per task: tracked hours × this rate. Invloo picks the invoice
				design.
			</p>
		</form>
	);
}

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
	const account = useQuery(INVLOO_ACCOUNT, { skip: !open });
	const connected =
		!!account.data?.invlooAccount && !account.data.invlooAccount.needsReconnect;
	const vars = { slug, projectId };
	const billing = useQuery(PROJECT_BILLING, {
		variables: vars,
		skip: !open,
		fetchPolicy: "cache-and-network",
	});
	const b = billing.data?.projectBilling;
	const setup = b?.setup ?? null;
	const [editing, setEditing] = useState(false);
	const [create, creating] = useMutation(CREATE_INVLOO_INVOICE, {
		refetchQueries: ["ProjectBilling"],
	});
	const [save, saving] = useMutation(SET_PROJECT_BILLING, {
		refetchQueries: ["ProjectBilling"],
		awaitRefetchQueries: true,
	});
	const failed =
		account.error && !account.data
			? { error: account.error, retry: account.refetch }
			: connected && billing.error && !b
				? { error: billing.error, retry: billing.refetch }
				: null;
	const loading =
		!failed && ((account.loading && !account.data) || (connected && !b));
	const form = connected && b && (!setup || editing);

	async function make() {
		try {
			const res = await create({ variables: vars });
			const link = res.data?.createInvlooInvoice.link;
			toast.success("Draft made in Invloo", {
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
		<Modal
			open={open}
			onOpenChange={(o) => {
				onOpenChange(o);
				if (!o) setEditing(false);
			}}
			title="Billing"
			sub={
				setup && !editing
					? "Billed by the hour through Invloo. You send the invoices from there."
					: "Link this project to an Invloo client once."
			}
			busy={creating.loading || saving.loading}
			footer={
				connected &&
				b && (
					<>
						<span className="sp" />
						{form ? (
							<>
								{setup && (
									<button
										type="button"
										className="btn btn-secondary"
										onClick={() => setEditing(false)}
									>
										Cancel
									</button>
								)}
								<button
									type="submit"
									form="billing-setup"
									className={cn(
										"btn btn-primary",
										saving.loading && "is-loading",
									)}
									disabled={saving.loading}
								>
									Save
								</button>
							</>
						) : (
							<>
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
									disabled={!b.ready || creating.loading}
									onClick={() => void make()}
								>
									Create draft in Invloo
								</button>
							</>
						)}
					</>
				)
			}
		>
			<div className="modal-b">
				{failed ? (
					<Failed error={failed.error} retry={failed.retry} />
				) : loading ? (
					<div aria-hidden="true" style={{ display: "grid", gap: 12 }}>
						<Sk w="100%" h={44} r={8} />
						<Sk w="40%" h={28} r={8} />
						<Sk w="100%" h={90} r={8} />
					</div>
				) : !connected ? (
					<div
						style={{
							display: "grid",
							justifyItems: "center",
							gap: 10,
							padding: "12px 0 4px",
							textAlign: "center",
						}}
					>
						<InvlooLogo className="size-10" />
						<p className="muted" style={{ maxWidth: 320, margin: 0 }}>
							Connect your Invloo account to bill this project. Drafts are made
							as you, with your role in Invloo.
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
				) : form ? (
					<SetupForm
						formId="billing-setup"
						setup={setup}
						saving={saving.loading}
						onSave={(next) =>
							save({ variables: { ...vars, ...next } }).then(() =>
								setEditing(false),
							)
						}
					/>
				) : (
					b &&
					setup && (
						<>
							<div className="row" style={{ gap: 10 }}>
								<InvlooLogo className="size-8 shrink-0" />
								<div className="grow" style={{ minWidth: 0 }}>
									<div className="trunc" style={{ fontWeight: 500 }}>
										{setup.contactName}
									</div>
									<div className="faint" style={{ fontSize: 12.5 }}>
										{setup.rateMinor
											? `${formatMinor(setup.rateMinor, setup.currency)} an hour`
											: setup.currency}
									</div>
								</div>
								<button
									type="button"
									className="btn btn-ghost btn-sm"
									onClick={() => setEditing(true)}
								>
									Edit
								</button>
							</div>
							<section>
								<div className="label">Ready to invoice</div>
								{b.ready ? (
									<>
										<div
											className="row"
											style={{ alignItems: "baseline", gap: 8 }}
										>
											<span
												style={{
													fontSize: 22,
													fontWeight: 600,
													letterSpacing: "-0.02em",
													fontVariantNumeric: "tabular-nums",
												}}
											>
												{formatMinor(b.ready.totalMinor, b.ready.currency)}
											</span>
											<span className="faint">{b.ready.label}</span>
										</div>
										<ul style={{ marginTop: 8 }}>
											{b.ready.lines.map((l) => (
												<li
													key={l.description}
													className="row"
													style={{
														gap: 10,
														padding: "7px 0",
														borderTop: "1px solid var(--q-divider)",
														fontSize: 13,
													}}
												>
													<span className="grow">{l.description}</span>
													<span className="faint">{l.quantity} h</span>
													<span
														style={{
															minWidth: 96,
															textAlign: "right",
															fontVariantNumeric: "tabular-nums",
														}}
													>
														{formatMinor(l.totalMinor, b.ready?.currency ?? "")}
													</span>
												</li>
											))}
										</ul>
									</>
								) : (
									<p className="faint" style={{ margin: 0 }}>
										Nothing new to bill. Tracked time shows here once it's
										stopped.
									</p>
								)}
								{b.alreadyInvoicedMinor > 0 && (
									<p
										className="faint"
										style={{ margin: "8px 0 0", fontSize: 12.5 }}
									>
										Already invoiced on this project:{" "}
										{formatMinor(b.alreadyInvoicedMinor, setup.currency)}
									</p>
								)}
							</section>
							{b.invoices.length > 0 && (
								<section>
									<div className="label">Invoices</div>
									<ul style={{ display: "grid", gap: 8 }}>
										{b.invoices.map((d) => (
											<li key={d.id} className="row" style={{ gap: 10 }}>
												<a
													href={d.link}
													target="_blank"
													rel="noopener noreferrer"
													style={{ fontWeight: 500 }}
												>
													{d.number ?? "Invoice"}
												</a>
												<span className="faint grow">{d.hours} h</span>
												<span style={{ fontVariantNumeric: "tabular-nums" }}>
													{formatMinor(d.totalMinor, d.currency)}
												</span>
												{d.status && (
													<span
														className={cn("badge", STATUS[d.status])}
														style={{ textTransform: "capitalize" }}
													>
														{d.status}
													</span>
												)}
											</li>
										))}
									</ul>
								</section>
							)}
						</>
					)
				)}
			</div>
		</Modal>
	);
}
