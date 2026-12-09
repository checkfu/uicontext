import { AgentEditor } from "../../../src/native/AgentEditor.ts"
import { padded } from "../demo.ts"

export default padded((h) => AgentEditor(h, {
	props: {
		id: "digest",
		name: "Weekly digest",
		instructions: { value: "Every Friday, summarize what changed in the pages you can open, at the top of Weekly notes.", tokens: [{ insert: "{Page}", label: "Page" }] },
		choices: [{ id: "trigger", label: "Runs", value: "schedule", options: [{ value: "manual", label: "When you run it" }, { value: "schedule", label: "On a schedule" }] }],
		tools: { items: [{ id: "comment", label: "Comment", on: true }, { id: "edit", label: "Edit pages", description: "Each edit waits for your answer.", on: false }] },
		knowledge: { label: "Pages it can open", items: [{ id: "weekly", label: "Weekly notes", detail: "Can edit" }, { id: "launches", label: "Launches", detail: "Can view" }], addLabel: "Share a page" },
		version: { state: "published", label: "v3" },
		can: ["edit", "delete"],
	},
}))
