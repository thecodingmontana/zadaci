import { useQuery } from "@apollo/client/react";
import { useEffect, useState } from "react";
import { MY_WEEK } from "@zadaci/shared/graphql/operations";
import { weekLines } from "@zadaci/shared/lib/badges";
import { localDay } from "@zadaci/shared/lib/streak";
import { useStored } from "#/lib/stored";

/** Monday's "Your week" on Home: what you got done last week, until you close it. */
export function WeekCard({ slug }: { slug: string }) {
	const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
	// read after mount: the server doesn't know the person's weekday
	const [monday, setMonday] = useState(false);
	useEffect(() => setMonday(new Date().getDay() === 1), []);
	const [closed, setClosed] = useStored(`week-closed:${slug}`, "");
	const today = localDay(tz);
	const { data } = useQuery(MY_WEEK, {
		variables: { slug, tz },
		skip: !monday || closed === today,
	});
	const week = data?.workspace?.myWeek;
	const lines = week ? weekLines(week) : [];
	if (!monday || closed === today || !lines.length) return null;
	return (
		<section className="week-card" aria-label="Your week">
			<span
				className="icon-[solar--cup-star-bold] size-5 week-icon"
				aria-hidden="true"
			/>
			<div className="grow">
				<div className="week-h">Your week</div>
				<div className="week-lines">{lines.join(" · ")}</div>
			</div>
			<button
				type="button"
				className="ibtn"
				aria-label="Close your week"
				onClick={() => setClosed(today)}
			>
				<span
					className="icon-[solar--close-circle-linear] size-4"
					aria-hidden="true"
				/>
			</button>
		</section>
	);
}
