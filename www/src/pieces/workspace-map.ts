import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [{ keys: ["tab"], does: "Move through the parts; the focused one lights up what it connects to", native: true }],
	accessibility: [
		"Each part is a link named by its label, its detail and what it connects to, in words.",
		"The lines are drawn for sight only; under 720px of room the map reads as a list of the same parts and connections.",
		"Fading and lighting up skip their transition when reduced motion is on.",
	],
	worstCase: { none: "Long names end in an ellipsis on the map, with the full name in the link's name and title; the list wraps them." },
}
