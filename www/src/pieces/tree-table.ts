import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [
		{ keys: ["arrowdown", "arrowup"], does: "Move between rows" },
		{ keys: ["arrowright"], does: "Open a row, or step into its cells and along them" },
		{ keys: ["arrowleft"], does: "Step back along the cells to the row, close it, or go to the row it sits under" },
		{ keys: ["home", "end"], does: "Go to the first or the last row; in a cell, the row's first or last cell" },
		{ keys: ["mod+home", "mod+end"], does: "Go to the first or the last row from a cell" },
		{ keys: ["pagedown", "pageup"], does: "Move ten rows" },
		{ keys: ["enter"], does: "Open or close a row with children, or open a row without" },
		{ keys: ["space"], does: "Select the row; with checkboxes, tick it and every row under it" },
		{ keys: ["shift+arrowdown", "shift+arrowup"], does: "With checkboxes, stretch the selection" },
		{ keys: ["mod+a"], does: "With checkboxes, select every row in view" },
		{ keys: ["*"], does: "Open every row beside this one" },
		{ keys: ["letters"], does: "Jump to the next row whose name starts with what’s typed" },
	],
	accessibility: [
		"A `treegrid` named by `label`. Each row has its level, its place among its siblings, `aria-expanded` when it has children and `aria-selected`; the first cell is the row's header. Only one row or cell is a Tab stop, and focus moves from there.",
		"It draws only the rows in view and gives each its `aria-rowindex`, so a screen reader knows where it is in thousands of rows; focus follows the keys past the edge, scrolling the row in.",
		"With `selection: \"multiple\"` each row has a `checkbox` that says “mixed” when only some rows under it are ticked. A row loading its children is `aria-busy`, and its “Loading…” row is a polite live region. A disabled row is `aria-disabled` and the arrow keys skip it.",
		"Left and Right follow the reading direction, and the chevrons turn to match. On a touch screen rows are 44px tall and each chevron and checkbox has a 44px target.",
	],
	worstCase: "worst-case.ts",
}
