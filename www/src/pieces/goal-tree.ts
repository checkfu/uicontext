import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [],
	accessibility: [
		"The goals are a list named “Goals” (or its `label`); each item gives its level, so a screen reader hears how deep it sits.",
		"A goal's name is a link with `href`.",
		"Health is said in words beside the dot, and the counts under it say how many are on track, at risk, off track and quiet.",
		"Progress is a progress bar named after its goal, with “3 of 8 done” as its value.",
		"On a phone each goal is a row; with `onOpen` the row is a button named by the goal, its health and its details.",
	],
	worstCase: "worst-case.ts",
}
