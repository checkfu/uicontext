import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [
		{ keys: ["letters"], does: "Search emoji" },
		{ keys: ["enter"], does: "In the search, pick the first match" },
		{ keys: ["arrowdown"], does: "In the search, move into the emoji" },
		{ keys: ["arrowleft", "arrowright", "arrowup", "arrowdown"], does: "Move between emoji; up from the top row goes back to the search" },
		{ keys: ["home", "end"], does: "Go to the first or the last emoji" },
	],
	accessibility: [
		"Each reaction is a toggle button (`aria-pressed`) that says the emoji, the count and who reacted, including you.",
		"Add a reaction opens the emoji picker in a popover that closes with Escape: its search field takes focus, so typing finds an emoji by name. Emoji you've already used are marked pressed; picking one again takes it back.",
	],
	worstCase: "worst-case.ts",
}
