import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { SampleEmail } from "../../../../src/SampleEmail.ts"
import { only } from "../../../../src/Emit.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, space } from "../../../../src/tokens.stylex.ts"

// A supplier's overdue notice: select the amount, or click a labelled value, and it joins the
// fields every notice like it gives up.

const styles = stylex.create({
	frame: { display: "grid", gap: space.md, maxInlineSize: "32rem" },
	fields: { margin: 0, fontSize: font.xs, color: color.muted, overflowWrap: "anywhere", whiteSpace: "pre-wrap" },
})

const body = "Hi,\n\nThe invoice below is 14 days overdue.\n\nInvoice number: NW-4471\nAmount due: $1,290.00\nDue date: Nov 18, 2026\n\nThanks,\nHarbor billing"

const Message = UiSchema.TaggedEnum({ Marked: { label: Schema.String, value: Schema.String } })

export const OverdueNotice = Html.component({
	name: "OverdueNoticeSample",
	model: Schema.Struct({ marked: Schema.Array(Schema.Struct({ label: Schema.String, value: Schema.String })) }),
	message: Message,
}).make({
	init: () => ({ marked: [{ label: "Invoice number", value: "NW-4471" }] }),
	update: { Marked: ($, { label, value }) => $.evolve({ marked: [...$.model.marked, { label, value }] }) },
	view: (h, model) =>
		h.div.attrs(sx(styles.frame)).children(
			SampleEmail(h, {
				props: { from: "billing@harbor.example", subject: "Invoice NW-4471 overdue", body, marked: model.marked },
				onEmit: only({ RequestedMark: ({ label, value }) => Message.Marked({ label, value }) }),
			}),
			h.p.attrs({ role: "status", ...sx(styles.fields) }).children(model.marked.map((m) => `${m.label} = ${m.value}`).join("\n")),
		),
})

export const example = { title: "Overdue notice" }
