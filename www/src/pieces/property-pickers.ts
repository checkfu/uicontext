import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [],
	accessibility: [
		"The pickers are a group named by its label. Each field is a button named “<field>: <value>”, or the field's empty words, so a row without a label column still says what it holds.",
		"A field with choices has `aria-haspopup=\"menu\"` and opens one menu: a search box, then the choices with the current one checked; a digit picks by position, and 0 is the empty choice where there is one. A date opens the date picker's calendar.",
		"Escape closes the menu and gives focus back to the field's button, as does a pick from a field that holds one value; a field that holds several stays open to tick another.",
		"A read-only field, or a disabled group, keeps its value readable but its button can't be pressed.",
	],
	worstCase: "worst-case.ts",
}
