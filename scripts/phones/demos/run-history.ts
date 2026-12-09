import { RunHistory } from "../../../src/native/RunHistory.ts"
import { padded } from "../demo.ts"

export default padded((h) => RunHistory(h, {
	props: {
		label: "Runs",
		status: "ready",
		timeZone: "UTC",
		runs: [
			{ id: "run-41", title: "Invoice sync", status: "failed", reason: "Rate limit exceeded", trigger: "Schedule", startedAt: "2026-11-29T16:00:00Z", durationMs: 4200, cost: { value: 2, unit: "tasks" }, version: "v12", can: ["replay", "replayFromStart", "delete"] },
			{ id: "run-40", title: "New lead to CRM", status: "running", trigger: "Webhook", onBehalfOf: { id: "ada", name: "Ada Lovelace", kind: "person" }, startedAt: "2026-11-29T15:10:00Z", can: ["stop"] },
			{ id: "run-39", title: "Weekly digest", status: "succeeded", trigger: "Schedule", startedAt: "2026-11-28T09:00:00Z", durationMs: 2100, cost: { value: 3, unit: "tasks" }, can: ["replay", "delete"] },
		],
	},
}))
