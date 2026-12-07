import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [
		{ keys: ["mod+enter"], does: "Send the note asking for changes" },
		{ keys: ["escape"], does: "Close the note" },
	],
	accessibility: [
		"A named section with a heading, a state in words (waiting, approved, changes asked) and the steps as an ordered list.",
		"Ask for changes opens a labelled note and moves focus into it; Escape closes it and focus returns to the button. Buttons held by a request say so with aria-disabled.",
		"A refusal is read out as an alert. Agents read the plan; approving one names it and a person confirms.",
	],
	worstCase: "worst-case.ts",
}
