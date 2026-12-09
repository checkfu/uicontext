import { ToolCallGroup } from "../../../src/native/ToolCallGroup.ts"
import { padded } from "../demo.ts"

export default padded((h) => ToolCallGroup(h, {
	props: {
		id: "turn-3",
		calls: [
			{ id: "a", kind: "read", target: "src/webhooks/send.ts", status: "succeeded", duration: 300 },
			{ id: "b", kind: "search", target: "DeliveryFailed", status: "succeeded", duration: 900 },
			{ id: "c", kind: "edit", target: "src/webhooks/send.ts", status: "succeeded", additions: 12, deletions: 4, duration: 1200 },
			{ id: "d", kind: "run", target: "bun test webhooks", status: "running" },
		],
	},
}))
