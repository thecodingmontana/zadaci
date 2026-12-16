import { isDark, setAppearance, useAppearance } from "#/lib/appearance";
import { toast } from "#/lib/toast";
import { cn } from "@zadaci/shared/lib/utils";
import { useClientValue } from "#/lib/client-value";

/** Light/dark switch for pages outside the app shell (homepage, sign-in, onboarding). */
export function ThemeToggle({ className }: { className?: string }) {
	// re-renders when the theme setting changes, and reads the page's class again
	useAppearance();
	// the server can't know the theme, so it renders the moon first
	const dark = useClientValue(isDark, false);

	return (
		<button
			type="button"
			className={cn("ibtn cursor-pointer", className)}
			data-tip="Toggle theme"
			aria-label="Toggle theme"
			onClick={() => {
				setAppearance({ theme: isDark() ? "light" : "dark" });
				toast.info(isDark() ? "Dark mode on" : "Light mode on", {
					duration: 1800,
				});
			}}
		>
			<span
				className={cn(
					dark ? "icon-[solar--sun-2-linear]" : "icon-[solar--moon-linear]",
					"size-4",
				)}
				aria-hidden="true"
			/>
		</button>
	);
}
