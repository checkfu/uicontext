import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [
		{ keys: ["escape"], does: "Close the add form" },
	],
	accessibility: [
		"A section named by its heading; the requests are a list named by the same heading.",
		"Each Remove button names whose request it takes back: “Remove Rise & Crumb’s request”.",
		"The add form is named “New customer request”; its picker and text box have labels, and Escape closes it.",
		"Why a request can't be added is said in an alert, so a screen reader reads it at once.",
		"On a phone each request is a row with the same buttons and names, and a customer's name is a link when it opens their page.",
	],
	worstCase: "worst-case.ts",
}
