import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [],
	accessibility: [
		"The policy is a fieldset named for what it governs; each setting is a labelled select, a checkbox or a number field.",
		"When the policy has turned the automation off, a notice says why, with Turn on beside it.",
		"On a phone each setting is a row of choices, read as a radio group.",
	],
	worstCase: { none: "Its settings are a few fixed choices and one number; the longest text is the notice, which wraps." },
}
