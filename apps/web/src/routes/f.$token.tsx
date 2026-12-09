import { createFileRoute, Link } from "@tanstack/react-router";
import { type FormEvent, useEffect, useState } from "react";
import { NOINDEX } from "@zadaci/shared/lib/seo";
import { PRIORITIES } from "@zadaci/shared/lib/tasks";

// A project's public intake form (ZAD-160): anyone with the link sends a request, which becomes
// a task in that project. The API (/api/intake/:token) checks it and limits how often.

export const Route = createFileRoute("/f/$token")({
	head: () => ({ meta: [NOINDEX, { title: "Send a request · Zadaci" }] }),
	component: IntakePage,
});

type Info = { project: string; workspace: string } | null;

function IntakePage() {
	const { token } = Route.useParams();
	// undefined while loading, null when the form doesn't exist
	const [info, setInfo] = useState<Info | undefined>(undefined);
	const [form, setForm] = useState({
		title: "",
		details: "",
		priority: "",
		name: "",
		email: "",
		website: "",
	});
	const [err, setErr] = useState("");
	const [busy, setBusy] = useState(false);
	const [sent, setSent] = useState(false);
	useEffect(() => {
		fetch(`/api/intake/${token}`)
			.then((r) => (r.ok ? r.json() : null))
			.then(setInfo)
			.catch(() => setInfo(null));
	}, [token]);
	const set = (k: keyof typeof form) => (v: string) =>
		setForm((f) => ({ ...f, [k]: v }));

	async function submit(e: FormEvent) {
		e.preventDefault();
		if (!form.title.trim()) return setErr("Say what you need in the title");
		setBusy(true);
		setErr("");
		const res = await fetch(`/api/intake/${token}`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(form),
		}).catch(() => null);
		setBusy(false);
		if (res?.ok) return setSent(true);
		const body = (await res?.json().catch(() => null)) as {
			error?: string;
		} | null;
		setErr(
			body?.error ?? "Couldn't send that. Check your connection and try again.",
		);
	}

	if (info === null)
		return (
			<div className="fullstate">
				<div className="box">
					<span className="code">FORM OFF</span>
					<h1>This form isn't available.</h1>
					<p>It was turned off, or the link is wrong.</p>
					<div className="row">
						<Link to="/" className="btn btn-primary">
							Go to Zadaci
						</Link>
					</div>
				</div>
			</div>
		);
	return (
		<div className="shared">
			<header className="shared-top">
				<span className="faint">
					{info ? (
						info.workspace
					) : (
						<span className="sk" style={{ width: 90, height: 12 }} />
					)}
				</span>
				<a href="/" className="faint">
					Made with Zadaci
				</a>
			</header>
			<section className="note-page" style={{ maxWidth: 560 }}>
				<h1 className="shared-title">Send a request</h1>
				<p className="muted" style={{ marginBottom: 20 }}>
					It goes to{" "}
					{info ? (
						<b>{info.project}</b>
					) : (
						<span className="sk" style={{ width: 80, height: 12 }} />
					)}{" "}
					as a task.
				</p>
				{sent ? (
					<div className="panel" style={{ padding: 16 }} role="status">
						<b>Thanks, it's in.</b>
						<p className="muted" style={{ marginTop: 4 }}>
							The team will pick it up from here.
						</p>
						<button
							type="button"
							className="btn btn-secondary btn-sm"
							style={{ marginTop: 12 }}
							onClick={() => {
								setSent(false);
								setForm((f) => ({
									...f,
									title: "",
									details: "",
									priority: "",
								}));
							}}
						>
							Send another
						</button>
					</div>
				) : (
					<form onSubmit={submit} className="stack" style={{ gap: 14 }}>
						<div className="field">
							<label className="label" htmlFor="f-title">
								What do you need?
							</label>
							<input
								id="f-title"
								className="input"
								maxLength={200}
								required
								value={form.title}
								onChange={(e) => set("title")(e.target.value)}
							/>
						</div>
						<div className="field">
							<label className="label" htmlFor="f-details">
								Details
							</label>
							<textarea
								id="f-details"
								className="input"
								rows={5}
								maxLength={9000}
								value={form.details}
								onChange={(e) => set("details")(e.target.value)}
							/>
						</div>
						<div className="field">
							<label className="label" htmlFor="f-priority">
								How urgent is it?
							</label>
							<select
								id="f-priority"
								className="input"
								value={form.priority}
								onChange={(e) => set("priority")(e.target.value)}
							>
								<option value="">Not sure</option>
								{PRIORITIES.filter((p) => p.id !== "none").map((p) => (
									<option key={p.id} value={p.id}>
										{p.name}
									</option>
								))}
							</select>
						</div>
						<div className="field">
							<label className="label" htmlFor="f-name">
								Your name
							</label>
							<input
								id="f-name"
								className="input"
								autoComplete="name"
								maxLength={100}
								value={form.name}
								onChange={(e) => set("name")(e.target.value)}
							/>
						</div>
						<div className="field">
							<label className="label" htmlFor="f-email">
								Your email, if you'd like a reply
							</label>
							<input
								id="f-email"
								type="email"
								className="input"
								autoComplete="email"
								maxLength={200}
								value={form.email}
								onChange={(e) => set("email")(e.target.value)}
							/>
						</div>
						{/* left empty by people (it's hidden); bots fill it in */}
						<input
							className="sr"
							tabIndex={-1}
							autoComplete="off"
							aria-hidden="true"
							name="website"
							value={form.website}
							onChange={(e) => set("website")(e.target.value)}
						/>
						{err && (
							<p className="err" role="alert">
								{err}
							</p>
						)}
						<div>
							<button
								type="submit"
								className="btn btn-primary"
								disabled={busy || !info}
							>
								{busy ? "Sending…" : "Send"}
							</button>
						</div>
					</form>
				)}
			</section>
		</div>
	);
}
