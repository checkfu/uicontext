import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [],
	accessibility: [
		"The button is a button named by its label; while the picker is open it says Opening… and can't be pressed again.",
		"The picker itself is the system's, so it reads as the platform's own.",
		"A failed pick is announced as an alert, saying why and what to do.",
		"Each chosen file has a Remove button named for the file.",
	],
	worstCase: { none: "It shows what was picked: long names cut in the middle, and photos as fixed tiles that wrap." },
}
