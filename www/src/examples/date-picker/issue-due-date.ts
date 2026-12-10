import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { DatePicker } from "../../../../src/DatePicker.ts"
import { epochDay } from "../../../../src/dates/DateMath.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, space, tracking } from "../../../../src/tokens.stylex.ts"

// An issue's due date. Type it, pick it, or write "next fri" in the calendar's box. The hint under
// the field says how far away it is, from the app's today.

const today = "2026-12-02"

const styles = stylex.create({
	card: { display: "grid", gap: space.lg, inlineSize: "min(100%, 22rem)" },
	key: { margin: 0, fontSize: font.xs, color: color.muted, fontVariantNumeric: "tabular-nums" },
	title: { margin: 0, fontSize: font.lg, fontWeight: 600, letterSpacing: tracking.title },
})

const Message = UiSchema.TaggedEnum({ PickedDue: { value: Schema.NullOr(Schema.String) } })

const hintOf = (due: string | null) => {
	if (due === null) return "No due date"
	const days = epochDay(due) - epochDay(today)
	if (days === 0) return "Due today"
	const words = new Intl.RelativeTimeFormat("en-US", { numeric: "auto" }).format(days, "day")
	return days < 0 ? `Overdue: due ${words}` : `Due ${words}`
}

export const IssueDueDate = Html.component({
	name: "IssueDueDate",
	model: Schema.Struct({ due: Schema.NullOr(Schema.String) }),
	message: Message,
}).make({
	init: () => ({ due: "2026-12-11" }),
	update: { PickedDue: ($, { value }) => $.evolve({ due: value }) },
	view: (h, { due }) =>
		h.div.attrs(sx(styles.card)).children(
			h.div.children(
				h.p.attrs(sx(styles.key)).children("ENG-142"),
				h.h3.attrs(sx(styles.title)).children("Export fails on workspaces over 10 GB"),
			),
			DatePicker(h, {
				props: { label: "Due date", value: due, today, locale: "en-US", description: hintOf(due), name: "due" },
				onEmit: { RequestedClose: () => undefined, RequestedChange: ({ value }) => Message.PickedDue({ value }) },
			}),
		),
})

export const example = {
	title: "Due date on an issue",
	description: "Type the date part by part, open the calendar with its button or Alt+↓, or write “next fri” in the calendar's box.",
	order: 1,
}
