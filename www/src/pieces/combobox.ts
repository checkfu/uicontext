import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [
		{ keys: ["enter", "space", "arrowdown"], does: "Open the list" },
		{ keys: ["letters"], does: "Filter the options" },
		{ keys: ["arrowdown", "arrowup"], does: "Move the highlight" },
		{ keys: ["enter"], does: "Pick the highlighted option" },
		{ keys: ["escape"], does: "Close without picking" },
	],
	accessibility: [
		"The trigger is a button that names the field and its value, such as \"Status: In progress\". Opening it puts focus in a filter field over the list, and the chosen option is marked checked.",
		"Agents read the current value and the choices, and pick one by value.",
	],
	worstCase: "worst-case.ts",
}
