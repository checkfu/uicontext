import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [],
	accessibility: [
		"Each group is named by its heading, and the heading reads as a heading.",
		"A row reads as one element: its label, detail and value together. A row that opens a screen is a link; one that acts is a button.",
		"A row with a switch at its end leaves the switch its own element, named by `ariaLabel`.",
		"The large title grows with the reader's text size, up to a limit, as the system's do.",
	],
	worstCase: { none: "A label wraps to two lines and a value is cut at the end, so a long one can't push the row off the screen." },
}
