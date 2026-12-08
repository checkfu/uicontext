import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [
		{ keys: ["tab"], does: "Move through each question’s box, Required switch, arrows and Edit" },
		{ keys: ["space"], does: "Ask or stop asking a field, or flip a switch", native: true },
	],
	accessibility: [
		"A section named by `label`. The questions are a list; each field’s box is named “Ask {field}”, and its arrows “Move {question} up” and “Move {question} down”.",
		"At the ends of the list the arrows are `aria-disabled` but stay reachable. Edit names its question and reports `aria-expanded`.",
		"Text fields save when you leave them, so typing never sends half a word. A read-only builder keeps every control and changes nothing.",
	],
	worstCase: "worst-case.ts",
}
