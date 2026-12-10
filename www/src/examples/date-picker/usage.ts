import { UiSchema } from "effect/ui"
import type { Html } from "effect/ui/html"
import { Schema } from "effect"
import { DatePicker } from "../../../../src/DatePicker.ts"

const Message = UiSchema.TaggedEnum({ PickedDue: { value: Schema.NullOr(Schema.String) } })

// `today` comes from the app, in the reader's time zone: the picker never reads the clock
export const DueDate = (h: Html.H<typeof Message.Type>, due: string | null, today: string) =>
	DatePicker(h, {
		props: { label: "Due date", value: due, today },
		onEmit: { RequestedClose: () => undefined, RequestedChange: ({ value }) => Message.PickedDue({ value }) },
	})
