import { UiSchema } from "effect/ui"
import type { Html } from "effect/ui/html"
import { Schema } from "effect"
import { SampleEmail } from "../../../../src/SampleEmail.ts"
import { only } from "../../../../src/Emit.ts"

const Message = UiSchema.TaggedEnum({ Marked: { label: Schema.String, value: Schema.String } })

// key it by the sample, so another email starts with no selection; the parser keeps each mark
export const MarkFields = (h: Html.H<typeof Message.Type>, sample: { readonly id: string; readonly from: string; readonly subject: string; readonly body: string }, marked: ReadonlyArray<{ readonly label: string; readonly value: string }>) =>
	SampleEmail(h, {
		key: sample.id,
		props: { from: sample.from, subject: sample.subject, body: sample.body, marked },
		onEmit: only({ RequestedMark: ({ label, value }) => Message.Marked({ label, value }) }),
	})
