import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [],
	accessibility: [
		"Markdown becomes real paragraphs, headings, lists, quotes and code blocks, so screen readers can move by them.",
		"Links open in a new tab; a link to an unsafe scheme (`javascript:`) keeps its words and draws no link.",
		"Raw HTML and syntax it doesn't know stay as the words written, never as markup, so nothing goes missing.",
	],
	worstCase: "worst-case.ts",
}
