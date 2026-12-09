import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [],
	accessibility: [
		"The list of triggers and the add form are each labelled by their heading; each trigger is a list item named for it.",
		"Pause, Resume, Check and Remove name the trigger they act on; Events says whether its recent events are shown and which list it opens.",
		"Remove asks in place first; a failing trigger's reason is a status, and a refusal is an alert.",
	],
	worstCase: "worst-case.ts",
}
