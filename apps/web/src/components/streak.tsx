import { useQuery } from "@apollo/client/react";
import { Link } from "@tanstack/react-router";
import { MY_STREAK } from "@zadaci/shared/graphql/operations";
import { streakNote } from "@zadaci/shared/lib/streak";

/** Your streak, next to Home's greeting, while the workspace has streaks on (playful Zadaci);
 * it opens your progress page. */
export function StreakChip({ slug }: { slug: string }) {
	const { data } = useQuery(MY_STREAK, {
		variables: { slug, tz: Intl.DateTimeFormat().resolvedOptions().timeZone },
		// a task finished elsewhere moves it: ask again whenever Home opens
		fetchPolicy: "cache-and-network",
	});
	const s = data?.workspace?.myStreak;
	if (!s) return null;
	return (
		<Link
			to="/w/$slug/progress"
			params={{ slug }}
			className={`streak${s.activeToday ? " on" : ""}`}
			data-tip={streakNote(s)}
			aria-label={`${s.days}-day streak. ${streakNote(s)} Open your progress.`}
		>
			<span className="icon-[solar--flame-bold] size-4" aria-hidden="true" />
			<span className="num">{s.days}</span>
			{s.days === 1 ? "day" : "days"}
			{s.frozen.length > 0 && (
				<span
					className="icon-[solar--snowflake-linear] size-3.5 streak-ice"
					aria-hidden="true"
				/>
			)}
		</Link>
	);
}
