import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [],
	accessibility: [
		"Each section has a heading, and each number is a field named by its label, with its unit (° or %) after it.",
		"When the selected layers disagree, the field is empty rather than showing one of their values.",
		"A fill swatch is a button named for its color, and the current one reads as selected. A frame's layout grid is a radio group.",
	],
	worstCase: { none: "It shows a few numbers for the selection; with many layers selected, a field they disagree on is left empty." },
}
