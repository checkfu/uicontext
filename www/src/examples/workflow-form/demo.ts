import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import type { WorkflowFormField } from "../../../../src/domain/ChatWorkflow.ts"
import { WorkflowForm } from "../../../../src/WorkflowForm.ts"

const fields: ReadonlyArray<WorkflowFormField> = [
	{ name: "what", label: "What's broken", kind: "text", options: [], required: true },
	{ name: "severity", label: "Severity", kind: "choice", options: ["SEV1: customers can't work", "SEV2: degraded", "SEV3: minor"], required: true },
	{ name: "impact", label: "Who's affected", kind: "long", options: [], required: false },
]

const Message = UiSchema.TaggedEnum({ Said: { text: Schema.String } })

// Report an incident: Submit with an empty field says what's missing; with every answer, it's sent.
export const IncidentForm = Html.component({ name: "IncidentForm", model: Schema.Struct({ said: Schema.String }), message: Message }).make({
	init: () => ({ said: "" }),
	update: { Said: ($, { text }) => $.evolve({ said: text }) },
	view: (h, model) => h.div.children(
		WorkflowForm(h, {
			key: "incident",
			props: { title: "Incident details", workflow: "Incident intake", fields },
			onEmit: {
				RequestedSubmit: ({ answers }) => Message.Said({ text: `Sent: ${answers["what"]}` }),
				RequestedSkip: () => Message.Said({ text: "Skipped. The run stopped." }),
				RequestedLater: () => Message.Said({ text: "It waits for later." }),
			},
		}),
		h.p.attrs({ role: "status" }).children(model.said),
	),
})

export const example = { title: "Workflow Form", uses: "domain" }
