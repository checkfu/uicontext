import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [],
	accessibility: [
		"The period's dates are a heading; when the stepping buttons are shown it reads out the new dates as people step.",
		"The previous and next buttons are named “Previous period” and “Next period”, and a button with nowhere to go is disabled.",
		"The counts are a description list, so each number is read with its name.",
		"Each section is named by its heading; a record's title is a link with `href`.",
		"Why a record needs attention is said in words beside it, not by color alone.",
		"On a phone each section has a heading, and with `onOpen` a title is a link that opens the record.",
	],
	worstCase: "worst-case.ts",
}
