import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [],
	accessibility: [
		"A group named by its label; each button is named by what it copies, such as “Copy link”, and shows that name with its shortcut on hover.",
		"A shortcut the app gives is set as `aria-keyshortcuts` and works from anywhere on the page, but never while typing in a field or with a dialog open.",
		"“Copied” is read out from a polite status; if the browser refuses, “Couldn't copy” shows beside the buttons.",
		"On a phone the same buttons sit in a row with the same names, without shortcuts.",
	],
	worstCase: "worst-case.ts",
}
