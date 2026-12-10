import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [],
	accessibility: [
		"A list named by its label; each draft is a button named “Open” and its heading, so Tab reaches it and a screen reader says what pressing it does.",
		"Each trash button names the draft it throws away: “Discard Refund stuck in pending”. With a mouse it shows on hover or focus; on a touch screen it always shows.",
		"A draft with no words in its title reads “Untitled”, never an empty name.",
		"On a phone each draft is a row with the same two buttons and names.",
	],
	worstCase: "worst-case.ts",
}
