import { UiSchema } from "effect/ui"
import type { Html } from "effect/ui/html"
import { Schema } from "effect"
import type { Property } from "../../../../src/domain/Record.ts"
import type { Outcome } from "../../../../src/domain/Outcome.ts"
import { InlineCreate } from "../../../../src/InlineCreate.ts"

const Message = UiSchema.TaggedEnum({
	Created: { request: Schema.String, title: Schema.String, description: Schema.String, values: Schema.Record(Schema.String, Schema.NullOr(Schema.String)) },
})

// a task under its parent: the chips start from the parent's values, and the app answers each request
export const SubTask = (h: Html.H<typeof Message.Type>, parent: string, fields: ReadonlyArray<Property>, values: Readonly<Record<string, string | null>>, outcomes: ReadonlyArray<Outcome>) =>
	InlineCreate(h, {
		props: { id: parent, label: "Add sub-task", placeholder: "Sub-task title", fields, values, describe: true, outcomes },
		onEmit: { RequestedCreate: (e) => Message.Created(e) },
	})
