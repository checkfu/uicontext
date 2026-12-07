import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema } from "effect"
import { Outcome, pending } from "../../../../src/domain/Outcome.ts"
import { PlanReview, PlanState } from "../../../../src/PlanReview.ts"
import { liveRegion, sx } from "../../../../src/Sx.ts"
import { color, font, space } from "../../../../src/tokens.stylex.ts"

export const example = {
	title: "Approve or ask for changes",
	description: "The agent waits on its plan. Approve it, or ask for changes and it writes a new one.",
}

const first = [
	"Read how the export job calls storage today",
	"Retry a timed-out upload three times, waiting longer each time",
	"Add a test for the third failure",
	"Run the typecheck and the export tests",
]
const second = [
	"Read how the export job calls storage today",
	"Retry a timed-out upload with the limit from config",
	"Add a test for the last failure",
	"Run the typecheck and the export tests",
]

const Message = UiSchema.TaggedEnum({
	RequestedApprove: {},
	RequestedRevise: { note: Schema.String },
	Settled: { request: Schema.String },
})

const Settle = Command.make("PlanReviewDemo/Settle", { args: { request: Schema.String } }, ({ request }) =>
	Effect.sleep(700).pipe(Effect.as(Message.Settled({ request }))))

const styles = stylex.create({
	frame: { display: "grid", gap: space.md, inlineSize: "min(100%, 30rem)" },
	said: { margin: 0, minBlockSize: "1.25rem", fontSize: font.sm, color: color.muted },
})

export const PlanReviewDemo = Html.component({
	name: "PlanReviewDemo",
	model: Schema.Struct({ round: Schema.Number, state: PlanState, outcome: Schema.NullOr(Outcome), said: Schema.String }),
	message: Message,
}).make({
	init: () => ({ round: 0, state: "proposed" as const, outcome: null, said: "" }),
	update: {
		RequestedApprove: ($) => $.evolve({ outcome: pending("approve"), said: "" }).run(Settle.make({ request: "approve" })),
		RequestedRevise: ($) => $.evolve({ outcome: pending("revise"), said: "" }).run(Settle.make({ request: "revise" })),
		Settled: ($, { request }) => request === "approve"
			? $.evolve({ state: "approved", outcome: null, said: "The agent started on the plan." })
			: $.evolve({ round: (n) => n + 1, state: "proposed", outcome: null, said: "The agent wrote a new plan." }),
	},
	view: (h, model) => h.div.attrs(sx(styles.frame)).children(
		PlanReview(h, {
			key: `plan-${model.round}`,
			props: { id: `export-retry-${model.round}`, summary: "Make the nightly export survive a slow storage call.", steps: model.round === 0 ? first : second, state: model.state, can: ["answer"], outcome: model.outcome },
			onEmit: { RequestedApprove: () => Message.RequestedApprove(), RequestedRevise: ({ note }) => Message.RequestedRevise({ note }) },
		}),
		h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.said) }).children(model.said),
	),
})
