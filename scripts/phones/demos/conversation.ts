import { Composer } from "../../../src/native/Composer.ts"
import { ChatScreen, ConversationView } from "../../../src/native/Conversation.ts"
import { ada, alan, scene, scout } from "../demo.ts"

const chat = [
	{ id: "c1", actor: ada, body: "Which invoices are still unpaid?", at: "2026-12-07T09:12:00Z" },
	{ id: "c2", actor: scout, body: "Three are past due:\n\n- **#1042** Northwind, $1,280, 12 days\n- **#1047** Bluefin, $640, 5 days\n- **#1051** Cedar & Pine, $2,150, 2 days\n\nWant me to send reminders?", at: "2026-12-07T09:12:20Z",
		reasoning: { seconds: 4 } },
	{ id: "c3", actor: ada, body: "Yes, but not to Cedar & Pine yet.", at: "2026-12-07T09:13:00Z" },
]

export default scene((h) => ChatScreen(h, {
	thread: ConversationView(h, { props: { messages: chat, me: ada.id, label: "Scout", locale: "en-US", timeZone: "UTC" } }),
	composer: Composer(h, { props: { label: "Message Scout", mentionables: [scout, alan] } }),
}))
