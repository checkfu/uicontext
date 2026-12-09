import { UiSchema } from "effect/ui"
import type { Html } from "effect/ui/html"
import { Schema } from "effect"
import type { WorkflowFormRequest } from "../../../../src/domain/ChatWorkflow.ts"
import { WorkflowForm } from "../../../../src/WorkflowForm.ts"

const Message = UiSchema.TaggedEnum({ Answered: { run: Schema.String, answers: Schema.Record(Schema.String, Schema.String) }, Skipped: { run: Schema.String } })

export const WaitingForm = (h: Html.H<typeof Message.Type>, form: WorkflowFormRequest) =>
	WorkflowForm(h, {
		props: { title: form.title, workflow: form.name, fields: form.fields },
		onEmit: {
			RequestedSubmit: ({ answers }) => Message.Answered({ run: form.run, answers }),
			RequestedSkip: () => Message.Skipped({ run: form.run }),
			RequestedLater: () => undefined,
		},
	})
