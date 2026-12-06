import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { SegmentedControl } from "../../../../src/SegmentedControl.ts"

// each segment says how many it holds; a 0 shows nothing
const shows = [
	{ value: "open", label: "In progress", count: 4 },
	{ value: "done", label: "Done", count: 12 },
	{ value: "later", label: "Later", count: 0 },
]

const Message = UiSchema.TaggedEnum({ PickedShow: { value: Schema.String } })

export const SavedFilter = Html.component({
	name: "SavedFilter",
	model: Schema.Struct({ show: Schema.String }),
	message: Message,
}).make({
	init: () => ({ show: "open" }),
	update: { PickedShow: ($, { value }) => $.evolve({ show: value }) },
	view: (h, { show }) =>
		SegmentedControl(h, { label: "Show", size: "sm", value: show, options: shows, onChange: (value) => Message.PickedShow({ value }) }),
})

export const example = {
	title: "With counts",
	description: "A count after each label says how many the segment holds.",
	order: 3,
}
