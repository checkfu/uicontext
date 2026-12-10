import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [],
	accessibility: [
		"The timeline is a list; the running cycle is marked current, and each start day is a time element.",
		"Progress rings are named by how much is done, and every number is also written out beside it.",
		"The breakdown is a tab list: arrow keys move between people, labels and priorities.",
		"The schedule's start day is a date picker; two months show at once and weekend days are shaded, not hidden.",
		"The sentence under the start day is a live region, so a new length or start reads out what runs now and when the next one starts.",
		"On a phone each cycle is one button that reads its name, state, start day and figures.",
	],
	worstCase: "worst-case.ts",
}
