import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { ChangesToolbar } from "../../../../src/ChangesToolbar.ts"
import { sx } from "../../../../src/Sx.ts"
import { viewPill } from "../../../../src/ViewPill.ts"
import { color, font, space } from "../../../../src/tokens.stylex.ts"

export const example = {
	title: "Over a review",
	description: "Six files from three commits. Switch between them; Split stays at the end.",
	order: 1,
}

const View = Schema.Literals(["files", "commits"])
const Message = UiSchema.TaggedEnum({ Viewed: { view: View }, Split: {} })
const styles = stylex.create({ frame: { inlineSize: "100%", maxInlineSize: "44rem" }, shown: { margin: 0, paddingBlock: space.md, fontSize: font.sm, color: color.muted } })

export const Toolbar = Html.component({ name: "ChangesToolbarExample", model: Schema.Struct({ view: View, split: Schema.Boolean }), message: Message }).make({
	init: () => ({ view: "files" as const, split: false }),
	update: { Viewed: ($, { view }) => $.evolve({ view }), Split: ($) => $.evolve({ split: (x) => !x }) },
	view: (h, model) => h.div.attrs(sx(styles.frame)).children(
		ChangesToolbar(h, {
			view: model.view, files: 6, commits: 3, additions: 214, deletions: 37, onView: (view) => Message.Viewed({ view }),
			end: h.button.attrs({ type: "button", "aria-pressed": model.split ? "true" : "false", ...sx(viewPill.pill, model.split && viewPill.current) }).on("click", Message.Split()).children("Split"),
		}),
		h.p.attrs({ role: "status", ...sx(styles.shown) }).children(model.view === "files" ? `Six changed files, ${model.split ? "side by side" : "in one column"}.` : "Three commits, newest first."),
	),
})
