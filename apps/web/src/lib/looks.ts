import { useMutation, useQuery } from "@apollo/client/react";
import {
	APPEARANCE,
	UPDATE_PREFERENCES,
} from "@zadaci/shared/graphql/operations";
import type { Preferences } from "@zadaci/shared/lib/preferences";
import { SHOP_LOOKS } from "@zadaci/shared/lib/xp";

type Looks = Pick<Preferences, "frame" | "confetti" | "voice" | "appIcon">;

/** The coin-shop looks you picked (lib/xp SHOP_LOOKS), from the account's preferences. */
export function useMyLooks(): Looks {
	return (useQuery(APPEARANCE, { fetchPolicy: "cache-first" }).data?.me
		?.preferences ?? {}) as Looks;
}

/** Picks a look ("none" turns that kind off). */
export function useSetLook() {
	const [save] = useMutation(UPDATE_PREFERENCES, {
		refetchQueries: ["Appearance", "Settings"],
		awaitRefetchQueries: true,
	});
	return (patch: Looks) => save({ variables: { patch } });
}

const COLORS = [
	"#f59e0b",
	"#ef4444",
	"#22c55e",
	"#3b82f6",
	"#a855f7",
	"#ec4899",
];

/** A burst of the picked confetti from the bottom of the screen; nothing when none is picked. */
export function celebrate(style: string | undefined) {
	const look = (
		SHOP_LOOKS as Record<string, { kind: string; shapes?: readonly string[] }>
	)[style ?? ""];
	if (look?.kind !== "confetti" || typeof document === "undefined") return;
	if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
	const shapes = look.shapes ?? [];
	const layer = document.createElement("div");
	layer.setAttribute("aria-hidden", "true");
	layer.style.cssText =
		"position:fixed;inset:0;pointer-events:none;overflow:hidden;z-index:9999";
	document.body.append(layer);
	const W = innerWidth;
	const H = innerHeight;
	const pieces = Array.from({ length: 70 }, (_, i) => {
		const el = document.createElement("span");
		const color = COLORS[i % COLORS.length];
		const glyph = shapes.length ? shapes[i % shapes.length] : "";
		el.textContent = glyph ?? "";
		el.style.cssText = `position:absolute;left:${W / 2}px;top:${H}px;color:${color};font-size:${14 + Math.random() * 10}px;line-height:1;${
			glyph
				? ""
				: `width:8px;height:12px;background:${color};border-radius:2px;`
		}`;
		layer.append(el);
		const angle = -Math.PI / 2 + (Math.random() - 0.5) * 1.6;
		const speed = H * (0.55 + Math.random() * 0.4);
		const dx = Math.cos(angle) * speed;
		const dy = Math.sin(angle) * speed;
		return el.animate(
			[
				{ transform: "translate(0,0) rotate(0deg)", opacity: 1 },
				{
					transform: `translate(${dx}px,${dy}px) rotate(${Math.random() * 540}deg)`,
					opacity: 1,
					offset: 0.6,
				},
				{
					transform: `translate(${dx * 1.2}px,${dy * 0.6 + H * 0.25}px) rotate(${Math.random() * 900}deg)`,
					opacity: 0,
				},
			],
			{
				duration: 1400 + Math.random() * 600,
				easing: "cubic-bezier(.2,.7,.4,1)",
			},
		).finished;
	});
	void Promise.allSettled(pieces).then(() => layer.remove());
}
