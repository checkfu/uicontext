import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [{ keys: ["enter"], does: "Replay with the values in the fields" }],
	accessibility: [
		"It's a form named for the run; each field has its own label.",
		"An edited field says Changed, with a Reset named for the field.",
		"The count of changes is a status, so a change is announced.",
	],
	worstCase: { none: "Its fields are the trigger's few outputs; a long value scrolls inside its field and a long label wraps." },
}
