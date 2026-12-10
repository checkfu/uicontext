import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [
		{ keys: ["enter", "mod+enter"], does: "Create it and stay, ready for the next one" },
		{ keys: ["mod+shift+enter"], does: "Create it and close" },
		{ keys: ["escape"], does: "Close, keeping what was typed" },
	],
	accessibility: [
		"Closed, it's one button named by its label. Open, it's a group with that name, and the title takes focus.",
		"The title's description says which keys create. After each record the title has focus again, so a list can be typed in one go.",
		"Each chip is a menu button that says its field and value: “Priority: High”. Its menu checks the current choice.",
		"A refusal is an alert with the reason, and Edit and try again puts the words back.",
		"On a phone the chips open sheets, and the return key creates.",
	],
	worstCase: "worst-case.ts",
}
