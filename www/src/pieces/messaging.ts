import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [],
	accessibility: [
		"A bubble is plain text in reading order, and an @mention in it is `<strong>`. Which side a bubble sits on isn’t announced, so say who’s speaking around it when that matters.",
		"A `ThreadEvent` is a `note`; its subject is a link with `href`, a button with `onSelect`, or plain text, and its icon is hidden from screen readers.",
		"A `TimeDivider` is a `<time>` element: pass `at` so it carries a machine-readable date.",
	],
	worstCase: "worst-case.ts",
}
