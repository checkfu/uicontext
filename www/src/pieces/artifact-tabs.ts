import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [
		{ keys: ["arrowleft", "arrowright"], does: "Move along the tabs; Home and End jump to the first and last" },
		{ keys: ["enter", "space"], does: "Show the focused tab, or open an artifact from Made here" },
		{ keys: ["delete"], does: "Close the focused tab; Made here stays" },
		{ keys: ["alt", "shift", "arrowright"], does: "Move the focused tab along" },
	],
	accessibility: [
		"The tabs are one tab list named for the chat; the shown one's content is its tab panel.",
		"Something still being made, or gone, stays in Made here, says why, and reads as unavailable.",
		"An artifact that already has a tab says Open in Made here.",
	],
	worstCase: "worst-case.ts",
}
