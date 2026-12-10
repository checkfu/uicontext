import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [],
	accessibility: [
		"Tab moves into the outline, which opens while focus is in it; each section's name is a button that jumps there.",
		"A navigation landmark named by its label; the marks are hidden from screen readers, and the names are always in the reading order.",
		"The section being read is marked with `aria-current=\"location\"`.",
		"A jump moves at once when the person asks for reduced motion.",
		"On a phone the same sections are a menu behind one button, named by the label.",
	],
	worstCase: "worst-case.ts",
}
