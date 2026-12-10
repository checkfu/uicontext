import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [],
	accessibility: [
		"A status message with a title, so a screen reader says it when it appears, without cutting in.",
		"It says who saved and that what the person typed is still there, so nothing reads as lost.",
		"Its two buttons say what each keeps: “Save mine over theirs” and “Use their version”. Tab reaches both.",
		"On a phone it's the same message and buttons.",
	],
	worstCase: "worst-case.ts",
}
