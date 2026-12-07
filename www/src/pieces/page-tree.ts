import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [
		{ keys: ["arrowdown", "arrowup"], does: "Move between pages" },
		{ keys: ["arrowright"], does: "Open a page’s children, or move into them" },
		{ keys: ["arrowleft"], does: "Close them, or move to the parent" },
		{ keys: ["home", "end"], does: "Go to the first or the last page" },
		{ keys: ["letters"], does: "Jump to a title" },
		{ keys: ["enter"], does: "Open the page" },
		{ keys: ["f2"], does: "Rename it; Enter keeps the name and Escape cancels" },
		{ keys: ["shift+f10"], does: "Open the page’s menu" },
		{ keys: ["alt+arrowup", "alt+arrowdown"], does: "Move the page among its siblings" },
	],
	accessibility: [
		"Each section is a WAI-ARIA tree and one Tab stop.",
		"A moved page keeps focus.",
		"Drops show a line before or after a row, or highlight the row for inside, and every drag has a keyboard twin.",
	],
	worstCase: "worst-case.ts",
}
