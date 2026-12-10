import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [
		{ keys: ["space"], does: "On the switch, turn the setting on or off" },
		{ keys: ["enter", "space", "arrowdown"], does: "On a choice, open its menu on the first option" },
		{ keys: ["arrowdown", "arrowup"], does: "Move between options" },
		{ keys: ["enter", "space"], does: "Pick the option" },
		{ keys: ["escape"], does: "Close the menu and return focus to its button" },
	],
	accessibility: [
		"The switch or the choice is named by the setting's title; its description is read with it.",
		"Saving, saved and a failed save are said in a live region, with the reason when it failed.",
		"A locked setting stays focusable, reads as read-only and says who can change it.",
	],
	worstCase: "worst-case.ts",
}
