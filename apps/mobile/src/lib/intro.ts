import * as SecureStore from "expo-secure-store";

const SEEN = "zadaci.intro-seen";

/** Whether this phone has been through the welcome screens. */
export const introSeen = () =>
	SecureStore.getItemAsync(SEEN)
		.then((v) => v === "1")
		.catch(() => false);

export const markIntroSeen = () =>
	SecureStore.setItemAsync(SEEN, "1").catch(() => {});
