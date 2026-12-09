import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [
		{ keys: ["enter"], does: "While naming a file or folder, save the name" },
		{ keys: ["escape"], does: "Stop naming, or clear the search" },
	],
	accessibility: [
		"A `section` named by `label`. The search is a labelled search box; All files, each folder and Trash are toggle buttons (`aria-pressed`) in a `toolbar`.",
		"Each file is a button read as its name and when it changed, in a list named for the open place. Its menu is named for the file and holds only what the file's role allows.",
		"New file says “Creating” and turns `aria-busy` while it waits. Deleting for good asks first in a dialog.",
	],
	worstCase: "worst-case.ts",
}
