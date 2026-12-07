import { recordView } from "./keys.ts"
import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: recordView([
		{ keys: ["arrowleft", "arrowright"], does: "Move to the nearest card in the next column" },
		{ keys: ["mod+arrowleft", "mod+arrowright"], does: "Move the card to the next column" },
		{ keys: ["alt+arrowup", "alt+arrowdown"], does: "Move the card within its column" },
		{ keys: ["home", "end"], does: "Go to the first or the last card in the column" },
	]),
	accessibility: [
		"Each card is a button.",
		"Every move is announced, and a refused move puts the card back with the reason.",
		"A locked card says why when it has focus or is tapped, and screen readers read the reason as its description.",
	],
	worstCase: "worst-case.ts",
}
