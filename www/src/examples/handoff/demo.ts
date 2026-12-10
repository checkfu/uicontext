import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Button } from "../../../../src/Button.ts"
import { Outcome } from "../../../../src/domain/Outcome.ts"
import { Handoff, HandoffAsk } from "../../../../src/Handoff.ts"
import { liveRegion, sx } from "../../../../src/Sx.ts"
import { color, font, space } from "../../../../src/tokens.stylex.ts"
import { notConnected, offers, repositories } from "./sample.ts"

const styles = stylex.create({
	stack: { display: "grid", gap: space.md, inlineSize: "min(100%, 32rem)" },
	done: { margin: 0, fontSize: font.sm, color: color.muted },
})

const Message = UiSchema.TaggedEnum({ Handed: { request: Schema.String, ask: HandoffAsk }, Again: {} })

export const HandoffDemo = Html.component({
	name: "HandoffDemo",
	model: Schema.Struct({ outcome: Schema.NullOr(Outcome), handed: Schema.NullOr(HandoffAsk) }),
	message: Message,
}).make({
	init: () => ({ outcome: null, handed: null }),
	update: {
		// a real app sends it and settles the request when its server answers
		Handed: ($, { request, ask }) => $.evolve({ outcome: { _tag: "Accepted", request }, handed: ask }),
		Again: ($) => $.evolve({ outcome: null, handed: null }),
	},
	view: (h, { outcome, handed }) =>
		h.div.attrs(sx(styles.stack)).children(
			handed === null && Handoff(h, {
				props: { id: "ENG-42", offers, notConnected, repositories, outcome },
				onEmit: { RequestedHand: ({ request, ...ask }) => Message.Handed({ request, ask }) },
			}),
			h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.done) }).children(handed === null ? null : `Handed ENG-42 to ${handed.agent} in ${handed.app}${handed.repository === "" ? "" : `, in ${handed.repository}`}.`),
			handed !== null && Button(h, { size: "sm", emphasis: "outline" }).on("click", Message.Again()).children("Hand it again"),
		),
})

export const example = { title: "On an issue", description: "A coding agent asks where to work; the support agent only needs what to do." }
