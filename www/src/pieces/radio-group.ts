import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [
		{ keys: ["arrowdown", "arrowup", "arrowleft", "arrowright"], does: "Pick the next or the previous option" },
		{ keys: ["space"], does: "Pick the focused option" },
	],
	accessibility: [
		"A radio group and one Tab stop.",
		"The group is named by its label and each option is described by its own description. Disabled options are skipped.",
	],
	worstCase: "worst-case.ts",
}
