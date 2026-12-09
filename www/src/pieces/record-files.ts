import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [],
	accessibility: [
		"The files are a list; each row is a link named “Open” and the file's name, opening in a new tab.",
		"Each Remove names the file it removes. Files on their way are marked busy.",
		"A drop anywhere on the page or a pasted screenshot adds files, unless a text field takes the paste.",
		"A file turned away, and a refusal from the app, are said in a status line with why.",
		"Add files is a real file input inside a labelled button, so the system's chooser and screen readers treat it as one.",
	],
	worstCase: "worst-case.ts",
}
