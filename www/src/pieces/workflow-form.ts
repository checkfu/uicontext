import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [{ keys: ["enter"], does: "In a line of text, submit the form", native: true }],
	accessibility: [
		"It's a form named for its title; each field has its label, and an optional one says so.",
		"An answer that can't be taken says why under its field, read with the field; a refusal from the app is an alert.",
	],
	worstCase: "worst-case.ts",
}
