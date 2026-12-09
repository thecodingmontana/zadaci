import { useEffect } from "react";
import { MY_TIMER } from "@zadaci/shared/graphql/operations";
import { localDay } from "@zadaci/shared/lib/streak";
import { isClosed } from "@zadaci/shared/lib/tasks";
import { fmtDay } from "@zadaci/shared/lib/time";
import { useThemeColor } from "heroui-native";
import { useQuery } from "@/lib/query";
import { accentPair } from "@/lib/theme";
import { useTasks } from "@/workspace/tasks";
import Today from "./today";

const SHOWN = 5;

/** Keeps the "Today" home-screen widget in step with what the app knows (tasks and the timer). */
export function useTodayWidget(slug: string | null) {
	const t = useTasks(slug);
	const timer = useQuery(MY_TIMER, slug ? { slug } : null).data?.workspace
		?.myTimer;
	const today = localDay(Intl.DateTimeFormat().resolvedOptions().timeZone);
	const due = t.tasks
		.filter(
			(x) =>
				x.assigneeId === t.meId &&
				!isClosed(x.status) &&
				!!x.dueDate &&
				x.dueDate.slice(0, 10) <= today,
		)
		.sort((a, b) => (a.dueDate ?? "").localeCompare(b.dueDate ?? ""));
	useThemeColor("accent"); // redraws when the accent changes
	const props = {
		signedIn: !!slug,
		accent: accentPair(),
		timer: timer
			? {
					title: timer.focusUntil ? "Focusing" : "Timer running",
					line: timer.taskName,
				}
			: null,
		tasks: due.slice(0, SHOWN).map((x) => {
			const late = x.dueDate!.slice(0, 10) < today;
			const where = t.project(x.projectId)?.title ?? "";
			return {
				id: x.id,
				name: x.name,
				note: [late ? `Overdue · ${fmtDay(x.dueDate)}` : "Due today", where]
					.filter(Boolean)
					.join(" · "),
				late,
			};
		}),
		more: Math.max(0, due.length - SHOWN),
	};
	const key = JSON.stringify(props);
	useEffect(() => {
		// wait for the first answer, so the widget never flashes "Nothing due today"
		if (slug && !t.ws) return;
		try {
			Today.updateSnapshot(props);
		} catch {}
		// oxlint-disable-next-line react-hooks/exhaustive-deps -- `key` is the props, as text
	}, [key]);
}
