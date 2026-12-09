import { UiSchema } from "effect/ui"
import type { Html } from "effect/ui/html"
import { draftOf, WorkflowDraft, type ChatWorkflow, type WorkflowApp } from "../../../../src/domain/ChatWorkflow.ts"
import { WorkflowEditor } from "../../../../src/WorkflowEditor.ts"
import { Schema } from "effect"

const Message = UiSchema.TaggedEnum({ Saved: { draft: WorkflowDraft, publish: Schema.Boolean }, Closed: {}, Described: { description: Schema.String } })

export const EditWorkflow = (h: Html.H<typeof Message.Type>, workflow: ChatWorkflow, channels: ReadonlyArray<{ id: string; label: string }>, apps: ReadonlyArray<WorkflowApp>) =>
	WorkflowEditor(h, {
		key: workflow.id,
		props: { draft: draftOf(workflow), channels, apps },
		onEmit: {
			RequestedSave: ({ draft, publish }) => Message.Saved({ draft, publish }),
			RequestedCancel: () => Message.Closed(),
			RequestedDesign: ({ description }) => Message.Described({ description }),
		},
	})
