import { type CSSProperties, Fragment, type ReactNode } from "react";
import { cn } from "@zadaci/shared/lib/utils";

// Text and block reveals for the landing page, all in CSS (src/styles.css, "Landing reveals"):
// on scroll they ride a view timeline, so they need no JavaScript and can never stay hidden;
// browsers without scroll timelines, and reduced motion, simply show everything.

/** Fades and lifts its children in as they scroll into view; `delay` (s) staggers siblings. */
export function Reveal({
	children,
	delay = 0,
	className,
	as: Tag = "div",
	immediate = false,
}: {
	children: ReactNode;
	delay?: number;
	className?: string;
	as?: "div" | "li" | "section";
	/** above the fold: play once on first paint instead of on scroll */
	immediate?: boolean;
}) {
	return (
		<Tag
			className={cn(immediate ? "lp-enter" : "lp-reveal", className)}
			style={{ "--i": delay * 10 } as CSSProperties}
		>
			{children}
		</Tag>
	);
}

/** A heading whose lines rise one after another from behind a mask. */
export function RiseLines({
	lines,
	id,
	className,
	as: Tag = "h2",
}: {
	lines: ReactNode[];
	id?: string;
	className?: string;
	as?: "h2" | "h3";
}) {
	return (
		<Tag id={id} className={className}>
			{lines.map((line, i) => (
				// oxlint-disable-next-line react/no-array-index-key -- fixed lines
				<Fragment key={i}>
					{/* the lines are blocks: without a space, search engines and screen readers read "Plan ityour way" */}
					{i > 0 && " "}
					<span className="lp-line">
						<span className="lp-rise" style={{ "--i": i } as CSSProperties}>
							{line}
						</span>
					</span>
				</Fragment>
			))}
		</Tag>
	);
}

/**
 * One screenshot in both themes: AVIF with a WebP fallback, each at full and half width, so phones
 * fetch the small one. Both are lazy: the browser then never fetches the theme it hides.
 */
export function ThemedPicture({
	src,
	width,
	height,
	sizes,
	alt,
	className,
	priority = false,
}: {
	/** e.g. "/landing/board": the files are <src>-<theme>[-<half>].<avif|webp> */
	src: string;
	width: number;
	height: number;
	sizes: string;
	alt: string;
	className?: string;
	/** near the top of the page: fetched before other images */
	priority?: boolean;
}) {
	const half = Math.round(width / 2);
	const set = (theme: string, ext: string) =>
		`${src}-${theme}-${half}.${ext} ${half}w, ${src}-${theme}.${ext} ${width}w`;
	return (["light", "dark"] as const).map((theme) => (
		<picture key={theme}>
			<source type="image/avif" srcSet={set(theme, "avif")} sizes={sizes} />
			<img
				src={`${src}-${theme}.webp`}
				srcSet={set(theme, "webp")}
				sizes={sizes}
				width={width}
				height={height}
				alt={alt}
				decoding="async"
				loading="lazy"
				fetchPriority={priority ? "high" : undefined}
				className={cn(
					className,
					theme === "light" ? "block dark:hidden" : "hidden dark:block",
				)}
			/>
		</picture>
	));
}

/** A real Zadaci screenshot: the light capture in light mode, the dark one in dark mode. */
export function Shot({
	name,
	alt,
	className,
	priority = false,
	sizes = "(min-width: 1200px) 1152px, 100vw",
}: {
	name: string;
	alt: string;
	className?: string;
	priority?: boolean;
	/** how wide it shows, so phones fetch the half-width file */
	sizes?: string;
}) {
	return (
		<ThemedPicture
			src={`/landing/${name}`}
			width={1440}
			height={823}
			sizes={sizes}
			alt={alt}
			priority={priority}
			className={cn(className, "h-auto w-full")}
		/>
	);
}
