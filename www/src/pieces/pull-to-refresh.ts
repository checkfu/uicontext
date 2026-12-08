import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [],
	accessibility: [
		"It's the platform's own refresh control, so the system spinner and its announcement come with it.",
		"A pull is a gesture, so screen reader users need another way to reload: give the list a Refresh action or button too.",
	],
	worstCase: { none: "It draws only a spinner over the list it reloads; there's no data to strain." },
}
