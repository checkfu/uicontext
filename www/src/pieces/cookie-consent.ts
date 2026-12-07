import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [
		{ keys: ["escape"], does: "In the choices, go back to the notice, or close them when Cookie settings opened them" },
	],
	accessibility: [
		"A region named by its heading, not a modal: the page stays usable, and a screen reader reaches it by landmark. It doesn't take focus when it first appears.",
		"Reject all and Accept all are the same kind of button, side by side, and come before Customize in reading order.",
		"Customize, or `open`, moves focus to the choices' heading. Each switch is named by its kind and described by its sentence; a needed kind reads “Always on” instead of a switch that can't move.",
	],
	worstCase: "worst-case.ts",
}
