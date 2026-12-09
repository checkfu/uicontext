import { Channel } from "../../../src/native/Channel.ts"
import { Composer } from "../../../src/native/Composer.ts"
import { ChatScreen } from "../../../src/native/Conversation.ts"
import { ada, alan, scene, scout } from "../demo.ts"

const channel = [
	{ id: "m1", actor: alan, body: "Deploy is green. Anyone seeing the login loop still?", at: "2026-12-07T08:40:00Z",
		reactions: [{ emoji: "👀", count: 2, mine: false, names: ["Ada", "Scout"] }] },
	{ id: "m2", actor: scout, body: "Checked 40 sessions since the deploy: none looped.", at: "2026-12-07T08:42:00Z",
		status: { status: "succeeded" as const, label: "Checked sessions", detail: "40 of 40" },
		replies: { count: 2, participants: [ada, alan], lastAt: "2026-12-07T08:51:00Z" } },
	{ id: "m3", actor: ada, body: "Closing ENG-41 then. Thanks @Scout.", at: "2026-12-07T08:55:00Z" },
]

export default scene((h) => ChatScreen(h, {
	thread: Channel(h, { props: { label: "#eng", messages: channel, me: ada.id, locale: "en-US", timeZone: "UTC", now: "2026-12-07T10:00:00Z" } }),
	composer: Composer(h, { props: { label: "Message #eng", mentionables: [scout, alan] } }),
}))
