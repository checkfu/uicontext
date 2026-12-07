import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [
		{ keys: ["mod+b", "mod+\\"], does: "Show or hide the sidebar" },
		{ keys: ["mod+."], does: "Show or hide the side panel" },
		{ keys: ["f6", "shift+f6"], does: "Move to the next or the previous region" },
		{ keys: ["mod+/"], does: "Show the keyboard shortcuts" },
		{ keys: ["arrowleft", "arrowright"], does: "On a resize handle, make the side narrower or wider" },
		{ keys: ["home", "end"], does: "On a resize handle, go to the narrowest or the widest" },
		{ keys: ["enter"], does: "On the sidebar's handle, hide the sidebar" },
		{ keys: ["escape"], does: "Close the side panel when it covers the page" },
	],
	accessibility: [
		"Each region is a named landmark: the rail's `nav`, the sidebar and side panel as labelled `aside`s, the tabs and status bar as labelled regions, and the page in `main`.",
		"F6 and Shift+F6 land on what's current in each region.",
		"The sidebar's button says whether it's shown (`aria-expanded`). Its edge is a focusable `separator`.",
		"On a narrow frame the sidebar is a drawer that closes with Escape or a click outside, and the side panel a sheet that takes focus and closes with Escape. Agents can show or hide the sidebar and the panel.",
	],
	worstCase: "worst-case.ts",
}
