import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [{ keys: ["enter", "space"], does: "Give the focused thumb, or take it back", native: true }],
	accessibility: [
		"The thumbs are a group named for what they rate; each is a toggle button, Helpful or Not helpful, with aria-pressed.",
		"On a touch screen each thumb is 44px across.",
	],
	worstCase: { none: "Two fixed buttons with no text: no data to strain." },
}
