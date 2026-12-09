import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { blankDraft, type WorkflowApp } from "../../../../src/domain/ChatWorkflow.ts"
import { WorkflowEditor } from "../../../../src/WorkflowEditor.ts"

const channels = [{ id: "general", label: "#general" }, { id: "incidents", label: "#incidents" }]
const apps: ReadonlyArray<WorkflowApp> = [{ app: "Issue tracker", actions: [{ action: "Create an issue", inputs: ["title", "priority"] }] }]

const Message = UiSchema.TaggedEnum({ Said: { text: Schema.String } })

// A new workflow: Save with no name says what's missing; with one, it's handed up.
export const NewWorkflow = Html.component({ name: "NewWorkflow", model: Schema.Struct({ said: Schema.String }), message: Message }).make({
	init: () => ({ said: "" }),
	update: { Said: ($, { text }) => $.evolve({ said: text }) },
	view: (h, model) => h.div.children(
		WorkflowEditor(h, {
			key: "new",
			props: { draft: blankDraft(), channels, apps },
			onEmit: {
				RequestedSave: ({ draft, publish }) => Message.Said({ text: `${publish ? "Published" : "Saved"} ${draft.name} with ${draft.steps.length} steps.` }),
				RequestedDesign: ({ description }) => Message.Said({ text: `Asked the AI: ${description}` }),
				RequestedCancel: () => Message.Said({ text: "Canceled." }),
			},
		}),
		h.p.attrs({ role: "status" }).children(model.said),
	),
})

export const example = { title: "Workflow Editor", uses: "domain" }
