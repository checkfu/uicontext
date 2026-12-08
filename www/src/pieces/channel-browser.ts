import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [],
	accessibility: [
		"The search field and both segmented controls are labelled; the channels are a list, and a channel's name is a button that opens it.",
		"Each Join and Leave names its channel. A join or leave on its way marks the row busy; a refusal is an alert.",
		"A private channel's lock is hidden from screen readers, which hear “Private” instead.",
		"Agents may read the channels, search them, and join, leave or open one by id; leaving is consequential.",
	],
	worstCase: "worst-case.ts",
}
