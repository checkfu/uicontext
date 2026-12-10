import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [{ keys: ["enter"], does: "In the field, take what was typed when it reads as a time, else the first pick" }],
	accessibility: [
		"A group named “Snooze until”; the field has the same name, and the picks are a list of buttons.",
		"Each pick says its label and its time, such as “Tomorrow, Thu, Dec 10, 9:00 AM”.",
		"Words that don't read as a time say so in a status line instead of picking nothing.",
	],
	worstCase: "worst-case.ts",
}
