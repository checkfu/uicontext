import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [
		{ keys: ["enter"], does: "Send" },
		{ keys: ["shift+enter"], does: "Start a new line" },
		{ keys: ["@"], does: "Mention someone; the arrows and Enter pick" },
		{ keys: ["escape"], does: "In an empty field, stop the agent’s reply" },
	],
	accessibility: [
		"Enter sends and Shift+Enter adds a line. The send button says why it's disabled when you can't send.",
		"Where the app answers sends, the box empties the moment a message is sent and stays open for the next; a refused message puts its words back in an empty box, or offers Put it back once you wrote more.",
		"After Send, and after a file is picked, the caret is back in the box.",
		"With `draftKey`, what you typed comes back after a reload, into an empty box: the browser keeps it in the tab’s session storage under that key, and lets it go once the message is sent.",
	],
	worstCase: "worst-case.ts",
}
