import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [{ keys: ["enter"], does: "Go to the focused heading", native: true }],
	accessibility: [
		"A `nav` landmark named by its `title`, holding a list of plain links; the heading being read is `aria-current=\"location\"`.",
		"Moving the mark changes no focus and isn't read out. The rail beside it moves at once when motion is reduced.",
	],
	worstCase: "worst-case.ts",
}
