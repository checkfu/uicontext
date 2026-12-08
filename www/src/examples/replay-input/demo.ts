import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { ReplayInput } from "../../../../src/ReplayInput.ts"
import { only } from "../../../../src/Emit.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, space } from "../../../../src/tokens.stylex.ts"

// A failed run's trigger data, to fix and replay: the deal came in without a billing email. Edit
// it, and Replay sends every value; the line under it shows what went.

const styles = stylex.create({
	frame: { display: "grid", gap: space.md, maxInlineSize: "24rem" },
	sent: { margin: 0, fontSize: font.xs, color: color.muted, overflowWrap: "anywhere" },
})

const fields = [
	{ path: "deal", label: "Deal", value: "Harbor Co renewal" },
	{ path: "amount", label: "Amount", value: "18400", type: "number" },
	{ path: "email", label: "Billing email", value: "", type: "email" },
]

const Message = UiSchema.TaggedEnum({ Replayed: { values: Schema.Record(Schema.String, Schema.String) } })

export const WonDeal = Html.component({
	name: "WonDealReplay",
	model: Schema.Struct({ sent: Schema.NullOr(Schema.String) }),
	message: Message,
}).make({
	init: () => ({ sent: null }),
	update: { Replayed: ($, { values }) => $.evolve({ sent: JSON.stringify(values) }) },
	view: (h, model) =>
		h.div.attrs(sx(styles.frame)).children(
			ReplayInput(h, { props: { label: "Replay Invoice won deals with changes", fields }, onEmit: only({ RequestedReplay: ({ values }) => Message.Replayed({ values }) }) }),
			h.p.attrs({ role: "status", ...sx(styles.sent) }).children(model.sent === null ? null : `Replayed with ${model.sent}`),
		),
})

export const example = { title: "Won deal" }
