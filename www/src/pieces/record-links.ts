import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [
		{ keys: ["enter"], does: "In the form, attach the link" },
		{ keys: ["escape"], does: "Close the form" },
	],
	accessibility: [
		"The links are a list; each is a link named by its title, with its site beside it, and opens in a new tab.",
		"Each Remove names the link it removes. A link on its way is marked busy.",
		"An address that isn't one says so under the field; a refusal is an alert and offers the text back.",
		"Agents may read the links and remove one by id.",
	],
	worstCase: "worst-case.ts",
}
