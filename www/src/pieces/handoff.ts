import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [{ keys: ["mod+enter"], does: "Hand it over from the instructions box" }],
	accessibility: [
		"The agents are one radio group: arrow keys move between them, and each reads its app and what it's good at.",
		"An app that didn't answer is named in words under the list, not left out.",
		"A refused hand says why in a status line, and the fields keep what was typed.",
	],
	worstCase: { none: "The offers are the app's data; long names wrap in the radio rows." },
}
