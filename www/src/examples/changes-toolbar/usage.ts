import { UiSchema } from "effect/ui"
import type { Html } from "effect/ui/html"
import { Schema } from "effect"
import { type ChangesView, ChangesToolbar } from "../../../../src/ChangesToolbar.ts"

const Message = UiSchema.TaggedEnum({ Viewed: { view: Schema.Literals(["files", "commits"]) } })

// the view is yours; draw the files or the commits under it
export const Bar = (h: Html.H<typeof Message.Type>, view: ChangesView) =>
	ChangesToolbar(h, { view, files: 6, commits: 3, onView: (v) => Message.Viewed({ view: v }) })
