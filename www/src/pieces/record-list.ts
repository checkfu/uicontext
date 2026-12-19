import { recordView } from "./keys.ts"
import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: recordView([
		{ keys: ["arrowleft", "arrowright"], does: "Move between a row’s cells; on a group, close or open it" },
		{ keys: ["home", "end"], does: "Go to the row’s first or last cell" },
		{ keys: ["pageup", "pagedown"], does: "Move ten rows" },
		{ keys: ["alt+arrowup", "alt+arrowdown"], does: "Move the row in a list you can reorder" },
		{ keys: ["j", "k", "arrowdown", "arrowup", "x"], does: "With `pageKeys`, from anywhere on the page: come into the list at its current row; x also selects it" },
		{ keys: ["escape"], does: "With `pageKeys`, from anywhere on the page while a selection or a peek card is open: close the peek card, or clear the selection" },
	]),
	accessibility: [
		"A tree grid: arrows move between rows and cells, Enter edits or opens, Space or X selects, Shift extends the selection, Mod+A selects all.",
		"j and k land on rows: they step over a group’s heading, which Tab or a click reaches.",
		"With `pageKeys` the list hears its keys from anywhere on the page where the page keys’ rule lets a single key through: not in a field, not with a menu or dialog open. With the pointer on a row and focus on no other control, Enter and the field keys act on that row; a letter held with Ctrl or ⌘ that isn’t Mod+A stays with the page.",
		"A locked cell, a refused edit or a note on a value shows its reason when the cell has focus or is tapped, and is read as the cell's description.",
	],
	worstCase: "worst-case.ts",
}
