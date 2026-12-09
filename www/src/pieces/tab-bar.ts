import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [],
	accessibility: [
		"The bar is a tab list. Each tab is named by its label and reads as selected when it's current: a tab on Android, a button on iOS, as each system's own bar reads.",
		"A count is said with the tab's name, as “Activity, 3 mentions”; the badge itself is hidden from screen readers.",
		"A tab's name grows with the reader's text size up to 1.3 times, so five still fit the width.",
	],
	worstCase: { none: "It holds two to five tabs of one short word each; a sixth is left out, and a long name is cut to one line." },
}
