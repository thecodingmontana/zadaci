export * from "@zadaci/shared/lib/toast";
import { toast } from "@zadaci/shared/lib/toast";

/** Copies text and says so: "Link copied", or "Couldn't copy the link". */
export function copy(text: string, what = "link") {
	return toast
		.promise(navigator.clipboard.writeText(text), {
			loading: `Copying ${what}…`,
			success: `${what[0]?.toUpperCase()}${what.slice(1)} copied`,
			error: `Couldn't copy the ${what}`,
		})
		.catch(() => {});
}
