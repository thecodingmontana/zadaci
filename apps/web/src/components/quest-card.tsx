import { useQuery } from "@apollo/client/react";
import { TEAM_QUEST } from "@zadaci/shared/graphql/operations";

/** The team's weekly goal on Overview, while the workspace has one (ZAD-151). */
export function QuestCard({ slug }: { slug: string }) {
	const quest = useQuery(TEAM_QUEST, { variables: { slug } }).data?.workspace
		?.quest;
	if (!quest) return null;
	const won = quest.done >= quest.goal;
	const pct = Math.min(100, Math.round((quest.done / quest.goal) * 100));
	return (
		<section className="week-card" aria-label="Team quest">
			<span
				className={`${won ? "icon-[solar--cup-star-bold]" : "icon-[solar--flag-bold]"} size-5 week-icon`}
				aria-hidden="true"
			/>
			<div className="grow">
				<div className="week-h">
					{won ? "Team quest done this week" : "Team quest"}
				</div>
				<div className="week-lines">
					{Math.min(quest.done, quest.goal)} of {quest.goal} tasks closed this
					week
				</div>
				<span
					className="level-bar"
					style={{
						display: "block",
						marginTop: 8,
						background: "color-mix(in srgb, var(--q-accent) 18%, transparent)",
					}}
					role="progressbar"
					aria-valuenow={pct}
					aria-valuemin={0}
					aria-valuemax={100}
					aria-label={`Team quest ${pct}% done`}
				>
					<span style={{ width: `${pct}%` }} />
				</span>
			</div>
		</section>
	);
}
