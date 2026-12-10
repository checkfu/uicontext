import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { QUEUE_STAGES, type QueueStage, ReviewQueue } from "../../../../src/ReviewQueue.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, corner, font, space, stroke } from "../../../../src/tokens.stylex.ts"
import { items, now } from "../_shared/review-queue.ts"

export const example = {
	title: "Beside a review",
	description: "Rosa's queue: three asked of her, four she opened. Switch views, fold a group, and open one.",
	order: 1,
}

const View = Schema.Literals(["review", "created"])
const Stage = Schema.Literals(QUEUE_STAGES as [QueueStage, ...Array<QueueStage>])
const Message = UiSchema.TaggedEnum({ Viewed: { view: View }, Opened: { id: Schema.String }, Folded: { stage: Stage } })

const styles = stylex.create({
	frame: { display: "flex", flexDirection: "column", inlineSize: "100%", maxInlineSize: "26rem", borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, overflow: "hidden", backgroundColor: color.raised },
	side: { paddingBlock: space.md },
	open: { margin: 0, paddingBlock: space.md, paddingInline: space.lg, borderBlockStartWidth: stroke.hairline, borderBlockStartStyle: "solid", borderBlockStartColor: color.line, fontSize: font.sm, color: color.muted },
})

export const Queue = Html.component({ name: "ReviewQueueExample", model: Schema.Struct({ view: View, open: Schema.NullOr(Schema.String), folded: Schema.Array(Stage) }), message: Message }).make({
	init: () => ({ view: "review" as const, open: null, folded: ["merged"] }),
	update: {
		Viewed: ($, { view }) => $.evolve({ view }),
		Opened: ($, { id }) => $.evolve({ open: id }),
		Folded: ($, { stage }) => $.evolve({ folded: (f) => (f.includes(stage) ? f.filter((x) => x !== stage) : [...f, stage]) }),
	},
	view: (h, model) => h.div.attrs(sx(styles.frame)).children(
		h.div.attrs(sx(styles.side)).children(ReviewQueue(h, {
			items, me: "Rosa", view: model.view, now, selected: model.open, folded: model.folded,
			onView: (view) => Message.Viewed({ view }), onOpen: (id) => Message.Opened({ id }), onFold: (stage) => Message.Folded({ stage }),
		})),
		h.p.attrs({ role: "status", ...sx(styles.open) }).children(model.open === null ? "Pick a pull request." : `Reviewing #${model.open}: ${items.find((i) => i.id === model.open)?.title ?? ""}`),
	),
})
