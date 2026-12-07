import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [
		{ keys: ["tab", "shift+tab"], does: "Move between the lists, their searches and the move buttons", native: true },
		{ keys: ["arrowdown", "arrowup"], does: "Move through a list" },
		{ keys: ["home", "end"], does: "First or last item" },
		{ keys: ["space"], does: "Tick or untick the focused item" },
		{ keys: ["shift+arrowdown", "shift+arrowup"], does: "Tick as you go" },
		{ keys: ["mod+a"], does: "Tick everything the search shows" },
		{ keys: ["enter"], does: "Move what's ticked to the other list, or the focused item when nothing is" },
	],
	accessibility: [
		"Each list is a multi-select `listbox` named by its title, inside a `section`; ticked items are `aria-selected`. One item per list is a Tab stop, so Tab reaches each list once.",
		"The move buttons sit in a group named “Move items” and say where they move to (“Move ticked to Selected”); a button with nothing to move is disabled. A status region says what moved, and where.",
		"After Enter, focus stays in the list on the item that took the moved one's place.",
		"Items and buttons are 44px tall on a touch screen. On a narrow screen the lists stack and the arrows turn to point down and up.",
	],
	worstCase: "worst-case.ts",
}
