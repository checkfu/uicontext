import { NotificationMatrix } from "../../../src/native/NotificationMatrix.ts"
import { padded } from "../demo.ts"

export default padded((h) => NotificationMatrix(h, {
	props: {
		label: "Notifications",
		channels: [{ id: "inbox", name: "Inbox" }, { id: "email", name: "Email", cadences: ["Right away", "Daily digest"] }, { id: "chat", name: "Chat", unavailable: "Connect a chat app in Integrations" }],
		groups: [
			{ name: "Pages", events: [{ id: "mention", label: "Mentioned", hint: "In a page or a comment" }, { id: "reply", label: "Replies to me" }, { id: "edit", label: "Edits to pages I follow" }] },
			{ name: "Account", events: [{ id: "sign-in", label: "New sign-in", locked: { email: "Security mail always sends" } }] },
		],
		value: { mention: ["inbox", "email"], reply: ["inbox"] },
	},
}))
