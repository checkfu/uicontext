import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [
		{ keys: ["arrowright", "arrowleft", "arrowup", "arrowdown"], does: "On a range thumb, move it a step", native: true },
		{ keys: ["pageup", "pagedown"], does: "On a range thumb, move it a large step", native: true },
		{ keys: ["home", "end"], does: "On a range thumb, go to the lowest or the highest", native: true },
	],
	accessibility: [
		"A region named “Filters”. Each facet's heading is a button that folds it (`aria-expanded`), and says how many of its choices are on, so a folded facet doesn't hide them.",
		"Each option is a checkbox named by its label and described by its count; an option that matches nothing is disabled unless it's ticked. Past the limit, Show more reveals the rest, and a ticked option always shows.",
		"A long facet's search box filters its options and says “No matches” in a status region. A range is a slider whose two thumbs are read as the facet's minimum and maximum, in its currency or unit.",
		"The active filters are a group of buttons, each named “Remove filter: …”, then Clear all.",
	],
	worstCase: "worst-case.ts",
}
