import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [
		{ keys: ["mod+f"], does: "Open the find bar, or go back to its field" },
		{ keys: ["enter"], does: "Go to the match before, toward the start of the chat" },
		{ keys: ["shift+enter"], does: "Go to the match after" },
		{ keys: ["escape"], does: "Close the find bar" },
	],
	accessibility: [
		"The bar is a `search` landmark around a labelled search field; the field takes focus when the bar opens.",
		"\"3 of 12\" is a polite status, so each step is read out; matches are marked with CSS highlights, which change no text.",
		"Previous, Next and Close are labelled icon buttons.",
	],
	worstCase: { none: "it holds a query and where it stands; the chat it searches is the app's, and a long one is the chat's to draw" },
}
