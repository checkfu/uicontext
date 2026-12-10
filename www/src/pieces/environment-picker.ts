import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [
		{ keys: ["enter", "space", "arrowdown"], does: "On the button, open the menu on its first choice" },
		{ keys: ["arrowup"], does: "On the button, open the menu on its last choice" },
		{ keys: ["arrowdown", "arrowup"], does: "Move between environments" },
		{ keys: ["home", "end"], does: "Go to the first or the last choice" },
		{ keys: ["enter", "space"], does: "Pick the environment, or ask for a new one" },
		{ keys: ["letters"], does: "Jump to the next choice that starts with what’s typed" },
		{ keys: ["escape"], does: "Close the menu and return focus to its button" },
		{ keys: ["tab"], does: "Close the menu and move on" },
	],
	accessibility: [
		"The button names the environment the session runs in.",
		"The environments are one radio group with the current one checked; each reads its repository and where it runs, in words.",
		"One still setting up, whose setup failed or whose device is offline is disabled and says why.",
	],
	worstCase: "worst-case.ts",
}
