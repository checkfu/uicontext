import { ConversationList } from "../../../src/native/ConversationList.ts"
import { padded } from "../demo.ts"

export default padded((h) => ConversationList(h, {
	key: "chats",
	props: {
		now: "2026-12-09T12:00:00Z",
		timeZone: "UTC",
		current: "c2",
		share: false,
		conversations: [
			{ id: "c1", title: "How do I file an expense?", updatedAt: "2026-12-02T09:00:00Z", pinned: true },
			{ id: "c2", title: "Who is on call this week?", updatedAt: "2026-12-09T10:00:00Z" },
			{ id: "c3", title: "Summarize the launch plan and every open question its owners still have", updatedAt: "2026-12-08T16:00:00Z" },
			{ id: "c4", title: "What changed in the handbook?", updatedAt: "2026-11-20T16:00:00Z" },
		],
	},
}))
