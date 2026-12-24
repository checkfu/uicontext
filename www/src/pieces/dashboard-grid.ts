import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [
		{ keys: ["arrowleft", "arrowright", "arrowup", "arrowdown"], does: "On a card's handle, move it, or change its size" },
		{ keys: ["enter", "space"], does: "Keep the change" },
		{ keys: ["escape"], does: "Put the card back, also during a drag" },
	],
	accessibility: [
		"The cards are a list named by `label`, and their order on the page is the order they're seen in: row by row, in the reading direction.",
		"While editing, each card has two buttons, “Move” and “Resize” with the card's `label`, described by the keys they take. When not editing there are none.",
		"A live region says each step: the column and row, or the width and height, then that it was kept or put back. Leaving a handle puts an unfinished change back.",
	],
	worstCase: "worst-case.ts",
}
