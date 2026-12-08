import { APK_URL } from "@zadaci/shared/lib/credits";
import { BTN_LG } from "./hero";
import { Reveal, RiseLines } from "./reveal";

// What the phone app does, each with the screen that shows it (public/app, captured from the app).
const SCREENS = [
	{
		name: "home",
		title: "Your day at a glance",
		body: "What's due, what's late and how each project is going, the moment it opens.",
	},
	{
		name: "my-tasks",
		title: "Plan on the go",
		body: "My Tasks, boards, calendar and timeline, grouped and filtered like the website.",
	},
	{
		name: "chat",
		title: "Talk where the work is",
		body: "Channels, threads and @mentions, with shared tasks and projects shown in full.",
	},
	{
		name: "task",
		title: "Every detail of a task",
		body: "Status, people, dates, subtasks and comments, saved the moment you change them.",
	},
];

const POINTS = [
	"Opens at once and works offline; changes sync when you're back",
	"Reply, mark done or mark read straight from a notification",
	"Notes with the website's editor, Zad the assistant, and search",
];

/** A phone frame around one screen, light or dark with the page. */
function Phone({ name, alt }: { name: string; alt: string }) {
	const img = {
		width: 540,
		height: 1169,
		decoding: "async" as const,
		loading: "lazy" as const,
	};
	return (
		<div className="overflow-hidden rounded-[28px] border-[5px] border-(color:--q-text) bg-(--q-text) shadow-xl dark:border-(color:--q-surface-3) dark:bg-(--q-surface-3)">
			<img
				{...img}
				src={`/app/${name}-light.webp`}
				alt={alt}
				className="block h-auto w-full dark:hidden"
			/>
			<img
				{...img}
				src={`/app/${name}-dark.webp`}
				alt={alt}
				className="hidden h-auto w-full dark:block"
			/>
		</div>
	);
}

/** The Android app: what it does, its screens, and the newest download. */
export function MobileApp() {
	return (
		<section
			id="mobile"
			aria-labelledby="mobile-title"
			className="scroll-mt-14 border-t border-(color:--q-border)"
		>
			<div className="mx-auto max-w-6xl px-4 py-20 sm:px-6 sm:py-28">
				<div className="flex flex-col gap-8 md:flex-row md:items-end md:justify-between">
					<div className="max-w-xl">
						<p className="text-[15px] font-medium text-(color:--q-text-3)">
							Zadaci for Android
						</p>
						<RiseLines
							id="mobile-title"
							lines={[
								"Your whole workspace,",
								<span key="pocket" className="text-(color:--q-text-4)">
									in your pocket.
								</span>,
							]}
							className="mt-3 text-[2.2rem] leading-[1.05] font-semibold tracking-[-0.035em] sm:text-5xl"
						/>
						<ul className="mt-6 flex flex-col gap-2 text-[15px] text-(color:--q-text-2)">
							{POINTS.map((p) => (
								<li key={p} className="flex gap-2.5">
									<span
										className="icon-[solar--check-circle-bold] mt-0.5 size-4.5 shrink-0 text-(color:--q-accent)"
										aria-hidden="true"
									/>
									{p}
								</li>
							))}
						</ul>
					</div>
					<Reveal delay={0.15} className="flex flex-col items-start gap-2">
						<a
							href={APK_URL}
							className="btn btn-primary"
							style={BTN_LG}
							download
						>
							<span
								className="icon-[simple-icons--android] size-5"
								aria-hidden="true"
							/>
							Download for Android
						</a>
						<span className="text-[13px] text-(color:--q-text-4)">
							Always the newest version · free · iPhone coming later
						</span>
					</Reveal>
				</div>

				<ol className="mt-14 grid grid-cols-2 gap-x-4 gap-y-10 sm:gap-x-6 lg:grid-cols-4">
					{SCREENS.map((s, i) => (
						<Reveal
							as="li"
							key={s.name}
							delay={i * 0.08}
							className="flex flex-col gap-4"
						>
							<Phone
								name={s.name}
								alt={`The app's ${s.title.toLowerCase()} screen`}
							/>
							<div>
								<h3 className="text-[15px] font-semibold tracking-tight">
									{s.title}
								</h3>
								<p className="mt-1 text-[13.5px] leading-relaxed text-(color:--q-text-3)">
									{s.body}
								</p>
							</div>
						</Reveal>
					))}
				</ol>
			</div>
		</section>
	);
}
