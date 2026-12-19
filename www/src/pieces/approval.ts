import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [{ keys: ["mod+enter"], does: "Give the main answer" }],
	accessibility: [
		"The exact action shows before the choices, so the person reads what they're allowing.",
		"No key turns it down: Escape answers nothing, so a card is never refused by the key that closes menus and dialogs.",
		"An answer applies only to the action named by `digest`: an agent can't answer a different action than the one it read.",
		"After an answer the card says who answered and when, and its buttons go away.",
	],
	worstCase: "worst-case.ts",
}
