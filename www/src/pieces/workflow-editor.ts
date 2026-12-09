import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [{ keys: ["tab"], does: "Reach each step's move and remove buttons, named for the step" }],
	accessibility: [
		"It's a region named for the workflow; each step is a list item named for its number and kind.",
		"A draft that can't be saved says why as an alert, under the steps.",
	],
	worstCase: "worst-case.ts",
}
