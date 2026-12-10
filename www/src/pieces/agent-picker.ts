import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [
		{ keys: ["enter", "space", "arrowdown"], does: "On the button, open the menu on its first choice" },
		{ keys: ["arrowup"], does: "On the button, open the menu on its last choice" },
		{ keys: ["arrowdown", "arrowup"], does: "Move between choices" },
		{ keys: ["home", "end"], does: "Go to the first or the last choice" },
		{ keys: ["enter", "space"], does: "Pick the agent, model or effort, or turn fast mode on or off" },
		{ keys: ["letters"], does: "Jump to the next choice that starts with what’s typed" },
		{ keys: ["escape"], does: "Close the menu and return focus to its button" },
		{ keys: ["tab"], does: "Close the menu and move on" },
	],
	accessibility: [
		"The button reads the whole choice, such as “Quill 4 · High effort · Fast”.",
		"The agent, the model and the effort are radio groups named for what they pick, each with the current one checked; fast mode is a checkbox with its price said in words.",
		"Only the efforts the picked model takes are offered, and fast mode only where it has one.",
	],
	worstCase: "worst-case.ts",
}
