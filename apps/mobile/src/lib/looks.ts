import {
	APPEARANCE,
	UPDATE_PREFERENCES,
} from "@zadaci/shared/graphql/operations";
import type { Preferences } from "@zadaci/shared/lib/preferences";
import { graphql } from "./api";
import { useQuery } from "./query";

export type Looks = Pick<
	Preferences,
	"frame" | "confetti" | "voice" | "appIcon"
>;

/** The coin-shop looks you picked (lib/xp SHOP_LOOKS), and a way to pick one ("none" is off). */
export function useMyLooks() {
	const q = useQuery(APPEARANCE, {});
	const looks = (q.data?.me?.preferences ?? {}) as Looks;
	const setLook = (patch: Looks) =>
		q.change(
			() => graphql(UPDATE_PREFERENCES, { patch }),
			(d) => {
				if (d.me) Object.assign(d.me.preferences, patch);
			},
		);
	return { looks, setLook };
}

let listener: (() => void) | undefined;
/** Fires the confetti picked in the coin shop, if any (LooksLayer draws it). */
export const celebrate = () => listener?.();
export const onCelebrate = (fn: () => void) => {
	listener = fn;
	return () => {
		if (listener === fn) listener = undefined;
	};
};
