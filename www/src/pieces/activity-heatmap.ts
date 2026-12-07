import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [
		{ keys: ["arrowright", "arrowleft"], does: "Go a week later or earlier" },
		{ keys: ["arrowdown", "arrowup"], does: "Go a day later or earlier" },
		{ keys: ["home", "end"], does: "Go to the first or the last day" },
		{ keys: ["pagedown", "pageup"], does: "Go four weeks later or earlier" },
		{ keys: ["enter", "space"], does: "Select the day" },
		{ keys: ["escape"], does: "Clear the highlight" },
	],
	accessibility: [
		"Each day the keys reach is announced with its count.",
		"The shade is never the only cue: the tooltip, the announcement and the table give every day's number.",
	],
	worstCase: "worst-case.ts",
}
