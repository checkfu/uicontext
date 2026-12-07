import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [
		{ keys: ["arrowright", "arrowleft"], does: "Move to the next or the previous score", native: true },
		{ keys: ["escape"], does: "Over the page, close it" },
	],
	accessibility: [
		"A region named “Feedback”. The scores are native radio buttons in a fieldset whose legend is the question: Tab reaches them once, and the end scores are named with their words (“0, Not likely”).",
		"Picking a score opens the follow-up, a labelled text box, and Send; nothing moves focus, so arrowing through the scores keeps working.",
		"The thank-you is written into a status region that's always in the page, so it's read when it comes. Close has a name and a full-size touch area.",
	],
	worstCase: "worst-case.ts",
}
