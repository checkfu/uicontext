import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [
		{ keys: ["enter"], does: "In a name field, save it" },
		{ keys: ["escape"], does: "In a name field, put the old name back" },
	],
	accessibility: [
		"Members opens a group of checkboxes, one per person, and says whether it's open.",
		"Rename, Archive and Restore name the team they change. A name that won't do is said under its field as you type.",
		"Refusals are announced, and agents must name the team they archive and the person they add or take off.",
	],
	worstCase: "worst-case.ts",
}
