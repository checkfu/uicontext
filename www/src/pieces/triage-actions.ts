import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [
		{ keys: ["shift+1"], does: "Accept: opens the window for a comment" },
		{ keys: ["shift+2"], does: "Decline: opens the window for the reason" },
		{ keys: ["shift+3"], does: "Mark as duplicate: asks the app for its search" },
		{ keys: ["h"], does: "Snooze: opens the snooze picker" },
	],
	accessibility: [
		"A toolbar named “Triage”: one Tab stop, the arrow keys move between its buttons, and each icon button is named for what it does, with its shortcut in the tooltip and in `aria-keyshortcuts`.",
		"Once snoozed, the Snooze button reads “Snoozed until Dec 14”.",
		"Accept and Decline open a dialog named for the item; the comment field is named by its placeholder, and Cmd/Ctrl+Enter confirms.",
		"The shortcuts work from anywhere on the page, but not while typing in a field or with a dialog or menu open. Turn them off with `shortcuts: false` when two show at once.",
		"On a phone the same buttons sit in a row and open sheets; there are no shortcuts.",
	],
	worstCase: "worst-case.ts",
}
