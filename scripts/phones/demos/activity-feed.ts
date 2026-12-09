import { Activity } from "../../../src/native/Activity.ts"
import { screen } from "../demo.ts"

export default screen((h) =>
	Activity(h, {
		props: {
			label: "Activity",
			now: "2026-03-14T16:00:00Z",
			timeZone: "UTC",
			locale: "en-US",
			entries: [
				{ id: "a1", actor: { id: "ada", name: "Ada Lovelace", kind: "person" }, action: "created this deal", at: "2026-03-13T09:12:00Z" },
				{ id: "a2", actor: { id: "scout", name: "Scout", kind: "agent" }, onBehalfOf: { id: "ada", name: "Ada", kind: "person" }, action: "changed the stage", from: { label: "Qualified" }, to: { label: "Proposal" }, at: "2026-03-14T10:02:00Z" },
				{ id: "a3", actor: { id: "scout", name: "Scout", kind: "agent" }, action: "set the amount", to: { label: "$48,200" }, at: "2026-03-14T10:03:00Z" },
				{ id: "a4", actor: { id: "grace", name: "Grace Hopper", kind: "person" }, action: "edited the summary", at: "2026-03-14T14:40:00Z", detail: "Added the renewal terms.", restore: "Restore" },
			],
		},
	}))
