import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [
		{ keys: ["arrowdown", "arrowup"], does: "Move between links" },
		{ keys: ["arrowright"], does: "Open a section, or move into it" },
		{ keys: ["arrowleft"], does: "Close it, or move to the parent" },
		{ keys: ["home", "end"], does: "Go to the first or the last link" },
		{ keys: ["enter"], does: "Follow the link" },
	],
	accessibility: [
		"A `nav` landmark whose sections are each a WAI-ARIA tree and one Tab stop; typing jumps to an item.",
		"The current page is `aria-current=\"page\"`. Shift+F10 opens an item's actions; Alt with the arrow keys moves a movable item.",
		"Counts and attention dots are read as words. Agents read the visible items and open one by id.",
	],
	worstCase: "worst-case.ts",
}
