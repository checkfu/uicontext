import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [],
	accessibility: [
		"A `nav` landmark with a list per repository; each row is a link whose name says the title, status, unread and change size aloud.",
		"Alt+Up and Alt+Down open the workspace before or after from anywhere on the page. Group headers are buttons with `aria-expanded`.",
		"Mark done and Archive are real buttons that show on hover and keyboard focus; agents must name the workspace they archive, and a person confirms. On a phone the done check is always there and a long press offers both.",
		"The Display menu's grouping, order and archive delay are radio groups and its toggles are checkboxes, each with its state; folded working agents are one button that says how many it shows.",
	],
	worstCase: "worst-case.ts",
}
