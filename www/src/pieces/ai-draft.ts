import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [{ keys: ["mod+enter"], does: "In the draft, put it where it's set to go" }],
	accessibility: [
		"It's a region named for what was asked. While the AI writes, the text is busy and Stop is a button; screen readers hear the end, not each word.",
		"The draft is a labelled field, and where it goes is a labelled choice. The confirm button says where: \"Post as a comment\".",
		"An empty confirm, a refusal or a failed run says why in a status line.",
	],
	worstCase: "worst-case.ts",
}
