import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [
		{ keys: ["enter"], does: "Editing a message, save it; in the emoji search, react with the first match" },
		{ keys: ["shift+enter"], does: "Editing a message, start a new line", native: true },
		{ keys: ["escape"], does: "Cancel the edit" },
	],
	accessibility: [
		"Each day is a named region with an ordered list of messages; each message names its author and time, and says when only you can see it.",
		"Message actions show on hover and on keyboard focus: quick reactions, find a reaction, reply in thread, save, and a menu with the rest. On a touch screen a long press opens them as a sheet.",
		"A message that mentions you, didn't send or was deleted says so in its name; a failed send's Retry is a button. The New line says how many messages are new, and a button jumps back to it.",
		"With `readers`, “Seen by” and the readers' faces sit under the last message each has read, in words; the faces are hidden from screen readers.",
		"Who's typing is announced. Agents read the newest messages and can react, open a thread or take a message's action, naming the message.",
	],
	worstCase: "worst-case.ts",
}
