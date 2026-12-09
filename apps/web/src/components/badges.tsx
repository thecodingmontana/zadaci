import { useQuery } from "@apollo/client/react";
import { useEffect } from "react";
import {
	MEMBER_BADGES,
	MEMBER_XP,
	MY_BADGES,
} from "@zadaci/shared/graphql/operations";
import { badge, newBadgesToast } from "@zadaci/shared/lib/badges";
import { toast } from "#/lib/toast";

/** Checks for newly earned badges when Home opens and says so once (playful Zadaci). */
export function BadgeWatch({ slug }: { slug: string }) {
	const { data } = useQuery(MY_BADGES, {
		variables: { slug, tz: Intl.DateTimeFormat().resolvedOptions().timeZone },
		fetchPolicy: "network-only",
	});
	const ids = data?.workspace?.myBadges?.map((b) => b.id);
	const key = ids?.join();
	useEffect(() => {
		if (!ids) return;
		const store = `badges-seen:${slug}`;
		try {
			const seen = JSON.parse(localStorage.getItem(store) ?? "[]") as string[];
			const t = newBadgesToast(ids, seen);
			if (t) toast.success(t.title, { desc: t.desc });
			localStorage.setItem(store, JSON.stringify(ids));
		} catch {}
		// oxlint-disable-next-line react-hooks/exhaustive-deps -- runs once per new set of badges
	}, [key, slug]);
	return null;
}

/** A member's badges on their page, while the workspace has badges on. */
export function MemberBadges({
	slug,
	memberId,
}: {
	slug: string;
	memberId: string;
}) {
	const { data } = useQuery(MEMBER_BADGES, { variables: { slug, memberId } });
	const list = data?.workspace?.memberBadges;
	if (!list) return null;
	return (
		<div className="badges" aria-label="Badges">
			{list.length ? (
				list.map((b) => {
					const d = badge(b.id);
					if (!d) return null;
					const when = new Date(b.earnedAt).toLocaleDateString(undefined, {
						month: "short",
						day: "numeric",
						year: "numeric",
					});
					return (
						<span
							key={b.id}
							className="earned"
							data-tip={`${d.note} Earned ${when}.`}
						>
							<span className={`${d.icon} size-4`} aria-hidden="true" />
							{d.name}
						</span>
					);
				})
			) : (
				<span className="faint">No badges yet</span>
			)}
		</div>
	);
}

/** A member's level and XP on their page, while the workspace has XP on. */
export function MemberLevel({
	slug,
	memberId,
}: {
	slug: string;
	memberId: string;
}) {
	const { data } = useQuery(MEMBER_XP, { variables: { slug, memberId } });
	const l = data?.workspace?.memberXp;
	if (!l) return null;
	const pct = Math.round(((l.xp - l.from) / (l.to - l.from)) * 100);
	return (
		<div
			className="level"
			data-tip={`${l.to - l.xp} XP to level ${l.level + 1}. XP comes from finished tasks (once they've stayed done a day), focus sessions and unblocking others, 100 a day at most.`}
		>
			<span className="level-n">Level {l.level}</span>
			<span
				className="level-bar"
				role="progressbar"
				aria-valuenow={pct}
				aria-valuemin={0}
				aria-valuemax={100}
				aria-label={`Level ${l.level}, ${pct}% to the next`}
			>
				<span style={{ width: `${pct}%` }} />
			</span>
			<span className="faint num">{l.xp} XP</span>
		</div>
	);
}
