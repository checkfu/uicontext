import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [
		{ keys: ["enter"], does: "In the settings window's search, open the first page found" },
	],
	accessibility: [
		"The page title is the page's `h1`, and each section is a region named by its heading.",
		"Sections hold native controls, so they keep the browser's keyboard and form behavior.",
	],
	worstCase: "worst-case.ts",
}
