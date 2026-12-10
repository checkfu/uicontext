import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [
		{ keys: ["arrowup", "arrowdown"], does: "Move between rows" },
		{ keys: ["arrowleft", "arrowright"], does: "Move the bar a day; time runs left to right in every language" },
		{ keys: ["shift+arrowleft", "shift+arrowright"], does: "Move the bar a week" },
		{ keys: ["alt+arrowleft", "alt+arrowright"], does: "Change the end date" },
		{ keys: ["enter"], does: "Open the record" },
		{ keys: ["l"], does: "With `linkable`, draw a dependency from the focused bar: Up and Down pick the bar it blocks, Enter adds it" },
		{ keys: ["escape"], does: "Cancel a drag or a dependency being drawn" },
	],
	accessibility: [
		"Each bar is focusable and says its dates and what blocks it. A locked bar says why when it has focus or is tapped.",
		"A new dependency drawn with L is read out as it's picked (\"Launch blocks Pricing\") and once it's added; the dot that drags one out is for pointers, so it's hidden from screen readers.",
	],
	worstCase: "worst-case.ts",
}
