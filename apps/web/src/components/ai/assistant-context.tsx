import { createContext, type ReactNode, useContext } from "react";
import { useStored } from "#/lib/stored";

// Whether Zad's panel is open, shared by the top bar, the command menu and the workspace layout.
// Kept apart from the panel itself, so pages don't load the whole chat until it's opened.

type Ctx = {
	open: boolean;
	setOpen: (open: boolean) => void;
	toggle: () => void;
};

const AssistantContext = createContext<Ctx | null>(null);

// a closed panel when there's no provider (a hot reload briefly makes a new context), never a crash
const CLOSED: Ctx = { open: false, setOpen: () => {}, toggle: () => {} };

export function useAssistant() {
	return useContext(AssistantContext) ?? CLOSED;
}

const KEY = "zadaci-assistant-open";

export function AssistantProvider({ children }: { children: ReactNode }) {
	// reopens where you left it (saved as 1 or 0 by older versions, true or false now)
	const [saved, setOpen] = useStored<boolean | number>(KEY, false);
	const open = Boolean(saved);
	return (
		<AssistantContext.Provider
			value={{ open, setOpen, toggle: () => setOpen(!open) }}
		>
			{children}
		</AssistantContext.Provider>
	);
}
