import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [],
	accessibility: [
		"An `article` named by the title. The title is the link a keyboard reaches; the picture repeats it for the pointer and is hidden from screen readers, so a card reads once.",
		"A sale price is read as “Sale price $148, Was $198”, the stars as “Rated 4.6 out of 5, from 1,284 ratings”, and the colors by name.",
		"Quick view and Add are named with the title (“Add Storm Shell Jacket to cart”); they show on hover or focus with a pointer, and always on a touch screen, where each is 44px. Adding is `aria-busy` and says “Adding…”.",
	],
	worstCase: "worst-case.ts",
}
