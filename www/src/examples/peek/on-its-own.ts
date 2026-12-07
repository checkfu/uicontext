import { UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Button } from "../../../../src/Button.ts"
import { Peek } from "../../../../src/Peek.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, corner, font, space } from "../../../../src/tokens.stylex.ts"
import { issueFields, issues } from "../_shared/issues.ts"

// Peek on its own, beside a view that isn't a record view: a short list of the issues due this
// week. The app holds which one is open; j and k (or the arrows) step through them.

const due = issues.filter((issue) => issue.values["status"] !== "done" && issue.values["due"] != null).slice(0, 5)

const styles = stylex.create({
	list: { display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: space.xs, margin: 0, padding: 0, listStyle: "none", inlineSize: "min(100%, 420px)" },
	item: {
		display: "flex",
		alignItems: "center",
		justifyContent: "space-between",
		gap: space.md,
		paddingBlock: space.sm,
		paddingInline: space.md,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.control,
		fontSize: font.sm,
	},
	title: { minInlineSize: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
})

const Message = UiSchema.TaggedEnum({
	ClickedPeek: { index: Schema.Number },
	ClosedPeek: {},
	SteppedPeek: { by: Schema.Literals([1, -1]) },
	Focused: {},
})

// closing hands focus to the row of the record last shown, which j and k may have moved past the one opened
const PeekButton = Html.ref("DueThisWeek.peek", "button")

export const DueThisWeek = Html.component({
	name: "DueThisWeek",
	model: Schema.Struct({ peeking: Schema.NullOr(Schema.Number) }),
	message: Message,
}).make({
	init: () => ({ peeking: null }),
	update: {
		ClickedPeek: ($, { index }) => $.evolve({ peeking: index }),
		ClosedPeek: ($) => {
			const shown = $.model.peeking === null ? undefined : due[$.model.peeking]
			const closed = $.evolve({ peeking: null })
			return shown === undefined ? closed : closed.run(HtmlCommand.focus(PeekButton.at(shown.id), () => Message.Focused()))
		},
		Focused: ($) => $.model,
		SteppedPeek: ($, { by }) =>
			$.evolve({ peeking: (at) => (at === null ? null : Math.min(due.length - 1, Math.max(0, at + by))) }),
	},
	view: (h, { peeking }) =>
		h.div.children(
			h.ul.attrs({ "aria-label": "Due this week", ...sx(styles.list) }).children(
				due.map((issue, index) =>
					h.li.key(issue.id).attrs(sx(styles.item)).children(
						h.span.attrs(sx(styles.title)).children(issue.title),
						Button(h, { size: "sm", emphasis: "ghost" })
							.ref(PeekButton.at(issue.id))
							.attrs({ "aria-label": `Peek at ${issue.prefix ?? issue.title}` })
							.on("click", Message.ClickedPeek({ index }))
							.children("Peek"),
					),
				),
			),
			Peek(h, {
				record: peeking === null ? undefined : due[peeking],
				fields: issueFields,
				position: { index: peeking ?? 0, count: due.length },
				onClose: Message.ClosedPeek(),
				onStep: (by) => Message.SteppedPeek({ by }),
			}),
		),
})

export const example = {
	title: "On its own",
	description: "Peek beside a plain list. The app holds which record is open and steps through them.",
	order: 1,
}
