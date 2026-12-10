import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [],
	accessibility: [
		"A section named by its heading; the stages are a list named “Stages”, and the releases a list named by the same heading.",
		"A release's name is a link with `href`, or a button with `onOpen`, and its whole row is the target.",
		"Where a release stands is said in words, not only by the dot's color.",
		"Ships In says “Ships in”, then the release, its stage and where it stands; it draws nothing when the record isn't in one.",
		"On a phone each release is a row named by its name, details and standing.",
	],
	worstCase: "worst-case.ts",
}
