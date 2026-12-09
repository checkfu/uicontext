import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [],
	accessibility: [
		"A native `<button>` with `aria-pressed`, named “Add to favorites” or “Remove from favorites”, so a screen reader says what pressing it does and whether it's on.",
		"The name is also the tooltip, for a pointer.",
		"On a phone the star is a button whose name changes the same way, and it reads as selected while it's on.",
	],
	worstCase: { none: "It's one star with two states: there's no data to strain." },
}
