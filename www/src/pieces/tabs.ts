import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [
		{ keys: ["arrowleft", "arrowright"], does: "Move between tabs" },
		{ keys: ["home", "end"], does: "Go to the first or the last tab" },
		{ keys: ["enter", "space"], does: "Show the focused tab’s panel" },
		{ keys: ["tab"], does: "Move into the panel" },
	],
	accessibility: [
		"Each panel is labelled by its tab. Set `keepMounted` on a tab whose panel holds unsaved input.",
	],
	worstCase: "worst-case.ts",
}
