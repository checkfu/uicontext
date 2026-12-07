import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [],
	accessibility: [
		"A bubble is plain text in reading order, and an @mention in it is `<strong>`. Which side a bubble sits on isn’t announced, so say who’s speaking around it when that matters.",
		"A `ThreadEvent` is a `note`; its subject is a link with `href`, a button with `onSelect`, or plain text, and its icon is hidden from screen readers.",
		"A `Receipt` says where a message has got to in words (“Delivered”, “Read 2:41 PM”), with the checks beside them hidden; it's a `status`, so a change is announced, and a failure is an `alert` with Retry as a button. Read is in color and in words, never color alone.",
		"`SeenBy` says “Seen by Maya, Tom and 3 others”; the faces are hidden, and the full list is its tooltip.",
		"A `TimeDivider` is a `<time>` element: pass `at` so it carries a machine-readable date.",
	],
	worstCase: "worst-case.ts",
}
