import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { HeldRuns } from "../../../../src/HeldRuns.ts"
import { only } from "../../../../src/Emit.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, space } from "../../../../src/tokens.stylex.ts"

// A churn alert that was off while three customers canceled. Run them, or discard them after the
// confirmation; the line under it says what happened.

const styles = stylex.create({
	frame: { display: "grid", gap: space.md, maxInlineSize: "32rem" },
	done: { margin: 0, fontSize: font.sm, color: color.muted },
})

const Message = UiSchema.TaggedEnum({ Ran: {}, Discarded: {} })

export const ChurnAlert = Html.component({
	name: "ChurnAlertHeld",
	model: Schema.Struct({ count: Schema.Number, done: Schema.NullOr(Schema.String) }),
	message: Message,
}).make({
	init: () => ({ count: 3, done: null }),
	update: {
		Ran: ($) => $.evolve({ done: `Ran ${$.model.count} held runs.`, count: 0 }),
		Discarded: ($) => $.evolve({ done: `Discarded ${$.model.count} held runs.`, count: 0 }),
	},
	view: (h, model) =>
		h.div.attrs(sx(styles.frame)).children(
			HeldRuns(h, {
				props: { count: model.count, reason: "They arrived while the workflow was off.", oldest: "yesterday" },
				onEmit: only({ RequestedRun: () => Message.Ran(), RequestedDiscard: () => Message.Discarded() }),
			}),
			h.p.attrs({ role: "status", ...sx(styles.done) }).children(model.done),
		),
})

export const example = { title: "Churn alert" }
