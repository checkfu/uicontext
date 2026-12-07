import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [],
	accessibility: [
		"The average is one image named “4.4 out of 5 stars”; the big number and the stars beside it aren't read twice.",
		"Each bar is a toggle button named with its stars and count (“5 stars: 4 reviews”), in a group named “Filter reviews by stars”; `aria-pressed` says which filter is on, and a bar with no reviews is disabled.",
		"When a filter is on, a status region says how many reviews match, with Show all beside it. Each review says its stars in words, and its text runs in its own direction.",
		"Bars and buttons are 44px tall on a touch screen.",
	],
	worstCase: "worst-case.ts",
}
