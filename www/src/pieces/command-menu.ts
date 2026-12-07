import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [
		{ keys: ["mod+k"], does: "Open the menu from anywhere on the page" },
		{ keys: ["letters"], does: "Search commands" },
		{ keys: ["arrowdown", "arrowup"], does: "Move the highlight" },
		{ keys: ["enter"], does: "Run the highlighted command, or open its next step" },
		{ keys: ["backspace"], does: "In an empty search, go back a step" },
		{ keys: ["escape"], does: "Close the menu" },
	],
	accessibility: [
		"The input is a combobox and the commands its listbox, so screen readers announce the active command.",
		"Disabled commands stay in the list and say why they can't run.",
	],
	worstCase: "worst-case.ts",
}
