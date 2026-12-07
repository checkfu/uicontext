import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [
		{ keys: ["enter", "space", "arrowdown"], does: "On the button, open the menu on its first item" },
		{ keys: ["arrowup"], does: "On the button, open the menu on its last item" },
		{ keys: ["arrowdown", "arrowup"], does: "Move between items" },
		{ keys: ["home", "end"], does: "Go to the first or the last item" },
		{ keys: ["enter", "space"], does: "Pick the item, or check it" },
		{ keys: ["arrowright"], does: "Open a submenu" },
		{ keys: ["arrowleft"], does: "Close a submenu" },
		{ keys: ["letters"], does: "Jump to the next item that starts with what’s typed" },
		{ keys: ["escape"], does: "Close the menu and return focus to its button" },
		{ keys: ["tab"], does: "Close the menu and move on" },
	],
	accessibility: [
		"Checkbox and radio items say whether they're checked, and shortcuts are read through `aria-keyshortcuts`.",
		"An icon-only trigger is named by its `label`.",
	],
	worstCase: "worst-case.ts",
}
