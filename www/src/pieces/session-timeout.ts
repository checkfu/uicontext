import type { Piece } from "./Piece.ts"
import { overlayClose } from "./keys.ts"

export const piece: Piece = {
	keyboard: [
		{ ...overlayClose, does: "Stay signed in: close the warning and ask to extend the session" },
	],
	accessibility: [
		"An alert dialog: it takes focus when the warning opens, holds it inside, and gives it back when it closes. Its title and sentence are read as it opens.",
		"The countdown is drawn every second but read aloud only at each whole minute, 30 and 10 seconds, so a screen reader isn't talked over.",
		"Stay signed in is one press, or Escape, as WCAG 2.2.1 asks of a time limit. When the time runs out a second alert dialog says so and offers Sign in again.",
	],
	worstCase: "worst-case.ts",
}
