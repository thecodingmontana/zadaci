import { router } from "expo-router";

/** A project's or task's own chat: opens it, or a page to start it (app/chat/about.tsx). */
export const openChatFor = (t: {
	kind: "project" | "task";
	id: string;
	title: string;
}) => router.push({ pathname: "/chat/about", params: t });
