import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [
		{ keys: ["arrowleft", "arrowright"], does: "Move between tabs" },
		{ keys: ["home", "end"], does: "Go to the first or the last tab" },
		{ keys: ["mod+enter"], does: "Send the request" },
		{ keys: ["tab", "shift+tab"], does: "In the body, indent or take an indent off" },
		{ keys: ["escape"], does: "In the body, make the next Tab leave it" },
	],
	accessibility: [
		"A section named by `label`. The URL field is described by the resolved address or the `{{variables}}` with no value; Params, Headers and Body are tabs, with one Tab stop among them.",
		"Each param and header row’s checkbox, fields and remove button are named for it (“Send Authorization”); on a touch screen the remove button reaches 44px. A body that isn’t valid JSON marks the field invalid and says why.",
		"The response is a live region, so its status, time and size are read when it lands; the body is a focusable block you can scroll from the keyboard.",
	],
	worstCase: "worst-case.ts",
}
