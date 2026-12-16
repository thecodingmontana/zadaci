import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { LandingFooter } from "#/components/home/closing";
import { LandingNav } from "#/components/home/landing-nav";
import {
	AREA_LABEL,
	type Change,
	changesByDay,
	DAY_PREVIEW,
	DAYS_PAGE,
	fmtChangeDay,
	KIND_ICON,
	KIND_LABEL,
} from "@zadaci/shared/lib/changelog";
import { CHANGES } from "@zadaci/shared/lib/changelog.generated";
import { pageHead } from "@zadaci/shared/lib/seo";

export const Route = createFileRoute("/changelog")({
	head: () =>
		pageHead(
			"Changelog · Zadaci",
			"Everything shipped and fixed in Zadaci, on the website and the Android app, newest first.",
			"/changelog",
		),
	component: Changelog,
});

// New in green, bug fixes in red, speed-ups in blue: theme tokens, readable in both themes
const KIND_STYLE: Record<Change["kind"], string> = {
	new: "bg-(--q-green-soft) text-(color:--q-green)",
	fixed:
		"bg-[color-mix(in_srgb,var(--q-red)_11%,transparent)] text-(color:--q-red)",
	faster:
		"bg-[color-mix(in_srgb,var(--q-blue)_11%,transparent)] text-(color:--q-blue)",
};
const FILTERS = [
	["all", "Everything"],
	["website", "Website"],
	["app", "App"],
] as const;

function Changelog() {
	const [area, setArea] = useState<(typeof FILTERS)[number][0]>("all");
	const [days, setDays] = useState(DAYS_PAGE);
	const [open, setOpen] = useState<string[]>([]);
	// "everywhere" changes belong to both the website and the app
	const shown = CHANGES.filter(
		(c) => area === "all" || c.area === area || c.area === "everywhere",
	);
	const byDay = changesByDay(shown);
	return (
		<div className="min-h-dvh bg-(--q-bg) text-(color:--q-text) antialiased">
			<LandingNav />
			<main className="mx-auto max-w-4xl px-4 py-16 sm:px-6 sm:py-20">
				<h1 className="text-[2.2rem] leading-[1.05] font-semibold tracking-[-0.035em] sm:text-5xl">
					Changelog
				</h1>
				<p className="mt-3 text-[15px] text-(color:--q-text-3)">
					Everything we've shipped and fixed, on the website and the Android
					app. Newest first.
				</p>
				<div
					role="group"
					aria-label="Show changes for"
					className="mt-8 flex flex-wrap gap-1.5"
				>
					{FILTERS.map(([id, label]) => (
						<button
							key={id}
							type="button"
							aria-pressed={area === id}
							onClick={() => setArea(id)}
							className={`btn btn-sm ${area === id ? "btn-secondary" : "btn-ghost"}`}
						>
							{label}
						</button>
					))}
				</div>
				<ol className="mt-10 flex flex-col">
					{byDay.slice(0, days).map(({ date, items }) => (
						<li
							key={date}
							className="grid gap-3 border-t border-(color:--q-border) py-6 sm:grid-cols-[9rem_1fr] sm:gap-6"
						>
							<time
								dateTime={date}
								className="font-ibm-plex-mono text-[12.5px] text-(color:--q-text-4) sm:pt-0.5"
							>
								{fmtChangeDay(date)}
							</time>
							<ul className="flex flex-col gap-3">
								{(open.includes(date)
									? items
									: items.slice(0, DAY_PREVIEW)
								).map((c) => (
									<li key={c.title} className="flex items-start gap-3">
										<span
											className={`mt-px inline-flex w-[4.6rem] shrink-0 items-center justify-center gap-1 rounded-md py-0.5 text-[11.5px] font-medium ${KIND_STYLE[c.kind]}`}
										>
											<span
												aria-hidden
												className={`${KIND_ICON[c.kind]} size-3`}
											/>
											{KIND_LABEL[c.kind]}
										</span>
										<span className="text-[14.5px] leading-snug">
											{c.title}
											{c.area !== "everywhere" && (
												<span className="ml-2 text-[12.5px] text-(color:--q-text-4)">
													{AREA_LABEL[c.area]}
												</span>
											)}
										</span>
									</li>
								))}
								{items.length > DAY_PREVIEW && (
									<li>
										<MoreButton
											open={open.includes(date)}
											onClick={() =>
												setOpen((o) =>
													o.includes(date)
														? o.filter((d) => d !== date)
														: [...o, date],
												)
											}
										>
											{open.includes(date)
												? "Show less"
												: `View ${items.length - DAY_PREVIEW} more`}
										</MoreButton>
									</li>
								)}
							</ul>
						</li>
					))}
				</ol>
				{byDay.length > days && (
					<div className="border-t border-(color:--q-border) pt-6 sm:pl-[10.5rem]">
						<MoreButton onClick={() => setDays((d) => d + DAYS_PAGE)}>
							View older changes
						</MoreButton>
					</div>
				)}
			</main>
			<LandingFooter />
		</div>
	);
}

function MoreButton({
	open,
	onClick,
	children,
}: {
	open?: boolean;
	onClick: () => void;
	children: string;
}) {
	return (
		<button
			type="button"
			aria-expanded={open}
			onClick={onClick}
			className="inline-flex items-center gap-1 text-[13.5px] font-medium text-(color:--q-text-3) hover:text-(color:--q-text)"
		>
			{children}
			<span
				aria-hidden
				className={`icon-[solar--alt-arrow-down-linear] size-3.5 transition-transform ${open ? "rotate-180" : ""}`}
			/>
		</button>
	);
}
