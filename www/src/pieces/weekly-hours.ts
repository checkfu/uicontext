import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [
		{ keys: ["arrowright", "arrowleft"], does: "Move to the next or the previous day" },
		{ keys: ["home", "end"], does: "Go to the first or the last day of the week" },
		{ keys: ["space", "enter"], does: "Turn the day on or off", native: true },
	],
	accessibility: [
		"A fieldset named by its label. The days are one Tab stop; each is a button named in full (\"Monday\") with `aria-pressed`.",
		"Hours that end the next day say so in a polite live line.",
		"On a phone each day is a checkbox at least 44 points square.",
	],
	worstCase: "worst-case.ts",
}
