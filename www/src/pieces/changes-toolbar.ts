import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [
		{ keys: ["tab"], does: "Move between Files, Commits and your controls", native: true },
		{ keys: ["enter", "space"], does: "Show the files or the commits", native: true },
	],
	accessibility: [
		"The bar is a toolbar; Files and Commits are a tab list, each with its count in its name.",
		"The change's size is read as lines added and removed.",
	],
	worstCase: "worst-case.ts",
}
