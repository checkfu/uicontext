import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [
		{ keys: ["arrowleft", "arrowright"], does: "Move between tabs" },
		{ keys: ["home", "end"], does: "Go to the first or the last tab" },
		{ keys: ["enter", "space"], does: "Open the focused tab" },
		{ keys: ["alt+shift+arrowleft", "alt+shift+arrowright"], does: "Move the tab along the strip" },
		{ keys: ["delete", "backspace"], does: "Close the tab" },
	],
	accessibility: [
		"A `tablist` with one Tab stop on the open tab.",
		"Each × is named for its tab (“Close Billing”) and left out of the Tab order, since Delete does the same; a tab with unsaved changes reads “(edited)”.",
		"Agents read the tabs and show, close or move one by id.",
	],
	worstCase: "worst-case.ts",
}
