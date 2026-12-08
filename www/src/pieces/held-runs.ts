import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [],
	accessibility: [
		"The card is a region named by its count: \"2 runs held\".",
		"Discard asks in place first, as an alert dialog with Discard and Keep them.",
		"While a request is on its way, both actions say they're unavailable rather than vanish.",
	],
	worstCase: { none: "It's a count, a sentence and two buttons; the sentence wraps and the buttons wrap under it." },
}
