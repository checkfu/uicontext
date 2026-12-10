import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [
		{ keys: ["tab"], does: "Move between the views, the group headers and the pull requests" },
		{ keys: ["enter", "space"], does: "Switch view, fold or open a group, or open a pull request" },
	],
	accessibility: [
		"The two views are a tab list; each carries its count.",
		"A group header says its stage and count and whether it's open.",
		"A row's stage, checks and new activity are named, not only colored; the age has the full time as its title.",
	],
	worstCase: "worst-case.ts",
}
