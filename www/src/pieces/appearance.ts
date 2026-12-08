import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [
		{ keys: ["arrowleft", "arrowright"], does: "Move between themes, or between choices in a row, and pick it" },
	],
	accessibility: [
		"Themes are a radio group named Theme; each card is a radio named for its theme, and the picked one is checked.",
		"Light or dark and density are segmented radio groups. Read-only, they still show the pick and say why they can't change.",
		"A refused change is announced where it was asked for.",
	],
	worstCase: { none: "A fixed list of themes and two short rows: no data grows." },
}
