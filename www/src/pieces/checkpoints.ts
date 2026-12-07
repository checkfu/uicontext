import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [{ keys: ["escape"], does: "Cancel a restore" }],
	accessibility: [
		"A list, newest first; each checkpoint names its turn, what was asked, how many files differ and when, and marks the current one in words.",
		"Restore asks in place and moves focus to Cancel; Escape cancels and focus returns to Restore. Buttons held by a request say so with aria-disabled.",
		"A status line says where the files are, or why nothing can be restored, and a refusal shows as an alert on its row.",
	],
	worstCase: "worst-case.ts",
}
