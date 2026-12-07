import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [
		{ keys: ["arrowleft", "arrowright"], does: "Pick the previous or the next option" },
	],
	accessibility: [
		"A radio group and one Tab stop; screen readers hear \"radio, 2 of 3\".",
		"The group is named by `label`; the sliding indicator and any icons are hidden from screen readers.",
	],
	worstCase: "worst-case.ts",
}
