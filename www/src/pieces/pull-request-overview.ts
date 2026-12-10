import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [
		{ keys: ["tab"], does: "Move to the title's actions, the issue's buttons and its link", native: true },
		{ keys: ["enter", "space"], does: "Link, write or unlink the issue", native: true },
	],
	accessibility: [
		"The overview is a region named by its number; the title is a heading at the level you give.",
		"Branches read in order, base then head, with the arrow named; the change size is read as lines added and removed.",
		"Status, reviewers and changes are a description list; each reviewer's answer and the checks' state are words, not only color.",
	],
	worstCase: "worst-case.ts",
}
