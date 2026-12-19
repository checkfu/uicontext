import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [
		{ keys: ["arrowdown", "j"], does: "Next item" },
		{ keys: ["arrowup", "k"], does: "Previous item" },
		{ keys: ["home", "end"], does: "Go to the first or the last item" },
		{ keys: ["e"], does: "Mark it done" },
		{ keys: ["u"], does: "Mark it read or unread" },
		{ keys: ["s"], does: "Snooze it, or wake a snoozed one" },
		{ keys: ["z"], does: "Undo" },
		{ keys: ["arrowdown", "arrowup"], does: "In the snooze choices, move between them" },
		{ keys: ["j", "k", "arrowdown", "arrowup"], does: "With `pageKeys`, from anywhere on the page: come into the list at its current item" },
	],
	accessibility: [
		"The rows are links in a list with one Tab stop.",
		"With `pageKeys` the list hears j, k and the arrows from anywhere on the page where the page keys’ rule lets a single key through: not in a field, not with a menu or dialog open.",
		"Each row says whether it's unread or needs you.",
		"A row that waits on you carries its answers as buttons. Agents must name the row they answer.",
	],
	worstCase: "worst-case.ts",
}
