// Quick capture: what something shared into Zadaci from another app becomes.

/** What a share becomes: the first link in it, or the text as a task title. */
export function shareTarget(text: string) {
	const url = text.match(/https?:\/\/\S+/)?.[0];
	if (url) return { kind: "bookmark", url } as const;
	const title = text.trim().split("\n")[0]!.slice(0, 200);
	return title ? ({ kind: "task", title } as const) : null;
}
