import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [
		{ keys: ["enter"], does: "Send the code, or sign in once it's typed" },
	],
	accessibility: [
		"The email field is a real email input with autocomplete, and its problem is tied to it with aria-describedby.",
		"The code boxes accept a pasted or autofilled code whole, and a wrong code is said under them.",
		"Sent again and signed out are announced as status; refusals as alerts.",
	],
	worstCase: { none: "One email and one code: nothing grows." },
}
