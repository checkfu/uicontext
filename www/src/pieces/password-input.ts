import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [{ keys: ["enter", "space"], does: "On the eye, show or hide the password", native: true }],
	accessibility: [
		"The input takes its name, hint and error from the field around it, and `autocomplete` tells a password manager whether to fill a password or suggest one.",
		"The button is named for what a press does, Show password or Hide password, and points at the input it changes. It's a Tab stop of its own after the input.",
	],
	worstCase: "worst-case.ts",
}
