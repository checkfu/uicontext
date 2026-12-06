import { UiSchema } from "effect/ui"
import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import { Schema } from "effect"
import { InlineDatabase } from "../../../../src/InlineDatabase.ts"
import { only } from "../../../../src/Emit.ts"

const Message = UiSchema.TaggedEnum({
	PickedView: { view: Schema.String },
	AddedTask: {},
})

// the frame around a record view: pass the Data Grid, Board or List that shows the current view
export const Tasks = (h: Html.H<typeof Message.Type>, view: string, count: number, records: View.Content<typeof Message.Type>) =>
	InlineDatabase(h, {
		props: {
			block: "tasks",
			title: "Launch tasks",
			views: [{ id: "all", label: "All tasks", layout: "table" }, { id: "board", label: "By status", layout: "board" }],
			view,
			count,
			create: "New task",
		},
		onEmit: only({
			RequestedView: ({ view }) => Message.PickedView({ view }),
			RequestedCreate: () => Message.AddedTask(),
		}),
		slots: { view: records },
	})
