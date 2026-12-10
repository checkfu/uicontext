import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [],
	accessibility: [
		"The rules are a named group and a list; each rule is a list item named for its pattern, and its summary reads as one line.",
		"Edit and Remove are buttons named for the rule's pattern. Editing opens a named form in place, and Enter saves it.",
		"Remove asks in place, in a group named for the rule. A problem with a save, or the app's refusal, is said as an alert under the rule.",
	],
	worstCase: "worst-case.ts",
}
