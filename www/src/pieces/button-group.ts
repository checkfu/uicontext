import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [
		{ keys: ["enter", "space"], does: "Press the focused button", native: true },
		{ keys: ["enter", "space", "arrowdown"], does: "On a split button's menu half, open the menu on its first item" },
		{ keys: ["arrowup"], does: "On the menu half, open the menu on its last item" },
		{ keys: ["escape"], does: "Close the menu and return focus to its button" },
	],
	accessibility: [
		"The buttons are a group named by its `label`, and each is its own Tab stop.",
		"A split button's menu half is a menu button named by `menuLabel`, since its chevron says nothing.",
	],
	worstCase: "worst-case.ts",
}
