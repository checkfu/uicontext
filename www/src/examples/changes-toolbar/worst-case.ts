import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { ChangesToolbar } from "../../../../src/ChangesToolbar.ts"
import { sx } from "../../../../src/Sx.ts"
import { space } from "../../../../src/tokens.stylex.ts"

export const example = {
	title: "Worst case",
	description: "A huge change with long controls in a narrow column, and an empty one.",
}

const Message = UiSchema.TaggedEnum({ Did: {} })
const styles = stylex.create({ rows: { display: "grid", gap: space.xl, maxInlineSize: "22rem" } })

export const Worst = Html.component({ name: "ChangesToolbarWorst", model: Schema.Struct({}), message: Message }).make({
	init: () => ({}),
	update: { Did: ($) => $.model },
	view: (h) => h.div.attrs(sx(styles.rows)).children(
		ChangesToolbar(h, { key: "huge", view: "commits", files: 12_408, commits: 1_204, additions: 1_482_210, deletions: 920_004, onView: () => Message.Did(), end: h.span.children("Benachrichtigungseinstellungen") }),
		ChangesToolbar(h, { key: "none", view: "files", files: 0, commits: 0, onView: () => Message.Did() }),
	),
})
