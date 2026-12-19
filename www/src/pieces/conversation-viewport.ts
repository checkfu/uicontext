import type { Piece } from "./Piece.ts"

export const piece: Piece = {
	keyboard: [],
	accessibility: [
		"The conversation is a named region that takes keyboard focus, so the arrow keys and Page Up and Page Down scroll it.",
		"Scrolling up stops following new messages; Jump to latest scrolls to the end and moves focus back to the conversation.",
		"While nothing is loaded (`loading`), Jump to latest isn't drawn, so nothing in the tab order leads to a message that isn't there yet.",
		"If the app already owns the scroll region, mount `AttachConversationViewport` on that same named, focusable element. Keep the growing content in its first child and use the mount's `canJump` state to render the Jump to latest button.",
	],
	worstCase: "worst-case.ts",
}
