import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [
		{ keys: ["escape"], does: "In a confirmation, keep things as they are" },
	],
	accessibility: [
		"Roles are native selects named for the person they change.",
		"Removing someone asks first, inline; suspending doesn't, since Restore undoes it. Both buttons name the person.",
		"The invite link is copied with a button that says whether it worked.",
		"Refusals are announced, and agents must name the person they suspend or remove.",
	],
	worstCase: "worst-case.ts",
}
