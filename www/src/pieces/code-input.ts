import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [
		{ keys: ["tab"], does: "Indent the selected lines, or type an indent at the caret" },
		{ keys: ["shift+tab"], does: "Take one indent off the lines" },
		{ keys: ["escape"], does: "Make the next Tab or Shift+Tab leave the field, until another key or a click" },
		{ keys: ["enter"], does: "Start a line with the same indentation" },
	],
	accessibility: [
		"The field is a textarea named by its FormField or `label`; the colored copy and the line numbers are hidden from screen readers.",
		"Tab indents, so the way out is said: “To leave, press Escape, then Tab” shows under the code and is read with the field, and a live region says when Tab leaves it. Read-only and disabled fields leave Tab alone.",
		"The problems under the code are part of the field’s description, each with its line and whether it’s a warning, and an error sets `aria-invalid`. They aren’t announced while someone types; pass FormField’s `error` when a save is refused.",
	],
	worstCase: "worst-case.ts",
}
