import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [
		{ keys: ["shift+f10"], does: "On a focused area, open its menu" },
		{ keys: ["arrowdown", "arrowup"], does: "Move between items" },
		{ keys: ["enter", "space"], does: "Pick the item, or check it" },
		{ keys: ["arrowright", "arrowleft"], does: "Open or close a submenu" },
		{ keys: ["letters"], does: "Jump to the next item that starts with what’s typed" },
		{ keys: ["escape", "tab"], does: "Close the menu and put focus back" },
	],
	accessibility: [
		"Each area it covers gets `tabindex=\"0\"`, so the keyboard reaches it and opens the same menu a right click or a long press does. While it’s open the rest of the page is hidden from screen readers, and closing it puts focus back where it was.",
		"Its rows are Menu’s: `menuitem`, `menuitemcheckbox` and `menuitemradio` that say whether they’re checked, with shortcuts read through `aria-keyshortcuts`. The area it opened from stays highlighted while it’s open.",
		"An action closes the menu from wherever it was picked, a submenu included. A checkbox or a radio item leaves it open.",
	],
	worstCase: "worst-case.ts",
}
