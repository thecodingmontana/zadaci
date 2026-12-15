import { Modal } from "#/components/q/modal";

// Help & resources: who to contact, where the code lives, and who made it.

import { MAKER, WEB_BUILT_WITH } from "@zadaci/shared/lib/credits";
import { REPO_URL, SPONSOR_URL, SUPPORT_EMAIL } from "@zadaci/shared/lib/seo";

const YEAR = new Date().getFullYear();

export { REPO_URL, SPONSOR_URL, SUPPORT_EMAIL };

export const supportMailto = () =>
	`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent("Zadaci support")}`;

export function CreditsModal({
	open,
	onOpenChange,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
}) {
	return (
		<Modal open={open} onOpenChange={onOpenChange} title="Credits" size="sm">
			<div className="modal-b credits">
				<a
					className="credits-maker"
					href={MAKER.url}
					target="_blank"
					rel="noreferrer"
				>
					<img src={MAKER.avatar} alt="" width={44} height={44} />
					<span className="grow">
						<span className="faint block" style={{ fontSize: 12 }}>
							Designed and built by
						</span>
						<b>{MAKER.handle}</b>
					</span>
					<span
						className="icon-[solar--arrow-right-up-linear] size-4 faint"
						aria-hidden="true"
					/>
				</a>
				{WEB_BUILT_WITH.map((group) => (
					<div key={group.title}>
						<div className="mh" style={{ padding: "0 0 8px" }}>
							{group.title}
						</div>
						<ul className="credits-list">
							{group.items.map(([name, href, logo]) => (
								<li key={name}>
									<a href={href} target="_blank" rel="noreferrer">
										{logo ? (
											<span
												className={`${logo} size-4 shrink-0`}
												aria-hidden="true"
											/>
										) : (
											<span className="credits-mono" aria-hidden="true">
												{name[0]}
											</span>
										)}
										<span className="trunc">{name}</span>
									</a>
								</li>
							))}
						</ul>
					</div>
				))}
				{/* the heart in GitHub Sponsors' pink, clear in both themes */}
				<a
					className="btn btn-secondary btn-sm justify-center"
					href={SPONSOR_URL}
					target="_blank"
					rel="noreferrer"
				>
					<span
						className="icon-[solar--heart-bold] size-4"
						style={{ color: "#db61a2" }}
						aria-hidden="true"
					/>
					Sponsor on GitHub
				</a>
				<div className="credits-links">
					<a
						className="btn btn-secondary btn-sm grow"
						href={REPO_URL}
						target="_blank"
						rel="noreferrer"
					>
						<span
							className="icon-[hugeicons--github] size-4"
							aria-hidden="true"
						/>
						Source code
					</a>
					<a className="btn btn-secondary btn-sm grow" href={supportMailto()}>
						<span
							className="icon-[hugeicons--mail-01] size-4"
							aria-hidden="true"
						/>
						Contact support
					</a>
				</div>
				<p className="faint credits-foot">Made with 💚 · © {YEAR} Zadaci</p>
			</div>
		</Modal>
	);
}
