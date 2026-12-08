import { getRandomValues, randomUUID } from "expo-crypto";

// The phone's JavaScript engine has no Web Crypto; TanStack DB's saved collections (lib/db.ts)
// need crypto.randomUUID or crypto.getRandomValues, so the app gives it the phone's secure ones
// before anything loads. The web preview's browser already has them.
const g = globalThis as { crypto?: Partial<Crypto> };
g.crypto ??= {};
g.crypto.getRandomValues ??= getRandomValues as Crypto["getRandomValues"];
g.crypto.randomUUID ??= randomUUID as Crypto["randomUUID"];
