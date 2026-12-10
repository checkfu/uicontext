import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [
		{ keys: ["mod+enter"], does: "Post the comment" },
		{ keys: ["escape"], does: "Cancel an edit" },
	],
	accessibility: [
		"Comments are a named region; each thread is a section named for the text it's about, and each comment an article named for its author, with a `<time>`.",
		"The box is the editor, a textbox named for what it's for (\"Reply…\"): `- `, `1. `, `> ` and backticks start a list, a quote or code. A plain box stands in while it loads; `rich: false` keeps it.",
		"Mod+Enter posts. Typing `@` opens a list of people and agents: Up and Down move, Enter or Tab picks, Escape closes.",
		"While editing, Escape cancels and Mod+Enter saves. A refused post puts the draft back with the reason as an alert.",
		"Agents post, edit, delete, resolve and stop, only on comments the reader owns; deleting is marked as consequential.",
	],
	worstCase: "worst-case.ts",
}
