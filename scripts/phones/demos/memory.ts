import { MemoryViewer } from "../../../src/native/Memory.ts"
import { padded } from "../demo.ts"

export default padded((h) => MemoryViewer(h, {
	props: {
		id: "tally",
		label: "What Tally remembers",
		timeZone: "UTC",
		locale: "en-US",
		can: ["correct", "forget", "approve", "reset"],
		memory: { state: "on" },
		entries: [
			{ id: "m1", text: "Reorder green coffee when any lot drops under 10 days of stock.", state: "proposed", author: "Taught by Sam", group: "Stock" },
			{ id: "m2", text: "The roastery closes on Sundays; nothing ships then.", state: "remembered", group: "Schedule", savedAt: "2026-11-28T14:00:00Z", source: { label: "Chat" } },
			{ id: "m3", text: "Halden Imports is the preferred supplier for Ethiopian lots.", state: "remembered", group: "Suppliers", savedAt: "2026-11-20T09:30:00Z" },
		],
	},
}))
