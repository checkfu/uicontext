import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [
		{ keys: ["mod+b", "mod+\\"], does: "Show or hide the sidebar" },
		{ keys: ["mod+."], does: "Show or hide the side panel" },
		{ keys: ["f6", "shift+f6"], does: "Move to the next or the previous region" },
		{ keys: ["mod+/"], does: "Show the keyboard shortcuts" },
		{ keys: ["alt+shift+up", "alt+shift+down"], does: "Move the focused link in a section you can reorder" },
	],
	accessibility: [
		"The page sits in a `main` landmark named by `mainLabel`, and the sidebar is a `nav` named for the app.",
		"The link for `current` is `aria-current=\"page\"`. PageBar's breadcrumbs are a `nav` named Breadcrumb, and the separators are hidden from screen readers.",
		"On a phone the sidebar is a drawer that closes with Escape or a press outside; ⌘. toggles the side panel.",
		"In a section you can reorder, a link moves with Alt+Shift+Up and Down and keeps focus; on a phone, Move up and Move down are its accessibility actions.",
	],
	worstCase: "worst-case.ts",
}
