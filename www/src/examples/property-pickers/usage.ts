import { UiSchema } from "effect/ui"
import type { Html } from "effect/ui/html"
import { Schema } from "effect"
import { type Field, FieldValue } from "../../../../src/domain/Record.ts"
import { PropertyPickers } from "../../../../src/PropertyPickers.ts"

const Message = UiSchema.TaggedEnum({ ChangedField: { key: Schema.String, value: FieldValue } })

// a draft's fields as chips in a create dialog; keep each change in the draft and pass it back
export const DraftFields = (h: Html.H<typeof Message.Type>, fields: ReadonlyArray<Field>, values: Readonly<Record<string, FieldValue>>) =>
	PropertyPickers(h, {
		props: { label: "Properties", fields, values, prompts: { assignee: "Assign" } },
		onEmit: { RequestedChange: ({ key, value }) => Message.ChangedField({ key, value }) },
	})
