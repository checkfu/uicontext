import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [
		{ keys: ["mod+enter"], does: "Send the message to the agent" },
	],
	accessibility: [
		"The line under the agent's name is a status region, so screen readers hear what it's doing as it changes.",
		"The plan and the steps are lists; each step's status is said in words, never by color alone.",
		"A refused message says why and offers the text back, so nothing typed is lost.",
		"Agents may hand the record over or stop the session; handing over is marked consequential, so a person confirms.",
	],
	worstCase: "worst-case.ts",
}
