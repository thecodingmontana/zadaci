// Web Crypto for the phone, before anything that saves data loads (lib/crypto-polyfill.ts)
import "./src/lib/crypto-polyfill";
// The web preview's shim must run before any route loads heroui-native; on Android it's empty.
import "./src/web-preview";
// the notification buttons' task must exist before Android asks for it (lib/push-actions.ts)
import "./src/lib/push-actions";
import "expo-router/entry";
