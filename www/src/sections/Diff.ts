import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Decision, Diff } from "../../../src/kit/Diff.ts"
import { sx } from "../../../src/Sx.ts"
import { gallery, Section } from "../Section.ts"

// Code with per-hunk accept, the same change side by side, and a text change.

// a diff takes the stage's whole width: side by side, two columns of code share it
const styles = stylex.create({ wide: { inlineSize: "100%", maxWidth: 880 } })

const before = `import { charge } from "./payments"

export async function checkout(cart: Cart) {
  const total = cart.items.reduce((sum, item) => sum + item.price, 0)
  if (total === 0) return null
  const receipt = await charge(cart.customer, total)
  log("charged", total)
  return receipt
}

function log(event: string, value: number) {
  console.log(event, value)
}`

const after = `import { charge } from "./payments"

export async function checkout(cart: Cart) {
  const total = cart.items.reduce((sum, item) => sum + item.price * item.quantity, 0)
  if (total <= 0) return null
  const receipt = await charge(cart.customer, total, { idempotencyKey: cart.id })
  log("charged", total)
  return receipt
}

function log(event: string, value: number) {
  metrics.increment(event, value)
}`

const Message = UiSchema.TaggedEnum({
	Decided: { hunk: Schema.String, decision: Decision },
	DecidedAll: { decision: Decision },
	ClickedReset: {},
})

export const DiffSection = Html.component({
	name: "DiffSection",
	model: Schema.Struct({ decisions: Schema.Record(Schema.String, Decision), all: Schema.NullOr(Decision) }),
	message: Message,
}).make({
	init: () => ({ decisions: {}, all: null }),
	update: {
		Decided: ($, { hunk, decision }) => $.evolve({ decisions: (d) => ({ ...d, [hunk]: decision }) }),
		DecidedAll: ($, { decision }) => $.evolve({ all: decision, decisions: {} }),
		ClickedReset: ($) => $.evolve({ decisions: {}, all: null }),
	},
	view: (h, model) => {
		const decisions =
			model.all === null ? model.decisions : Object.fromEntries(["3-3", "11-11"].map((k) => [k, model.all!] as const))
		return Section(h, {
			title: "Diff",
			children: [
				h.div.attrs(sx(gallery.column, styles.wide)).children(
					Diff(h, {
						key: "unified",
						props: {
							id: "gallery-diff",
							title: "src/checkout.ts",
							before,
							after,
							perHunk: true,
							context: 1,
							decisions,
						},
						onEmit: {
							Decided: ({ hunk, decision }) => Message.Decided({ hunk, decision }),
							DecidedAll: ({ decision }) => Message.DecidedAll({ decision }),
							RequestedComment: () => undefined,
							OpenedComment: () => undefined,
						},
					}),
					Diff(h, {
						key: "split",
						props: { id: "gallery-diff-split", title: "src/checkout.ts", before, after, layout: "split", context: 1 },
						onEmit: { Decided: () => undefined, DecidedAll: () => undefined, RequestedComment: () => undefined, OpenedComment: () => undefined },
					}),
					Diff(h, {
						key: "text",
						props: {
							id: "gallery-diff-text",
							title: "Step 3: Filter",
							kind: "text",
							before:
								'Only continue if the email subject contains "invoice".\nSend the attachment to the finance folder.',
							after:
								'Only continue if the email subject contains "invoice" or "receipt".\nSend the attachment to the finance folder.',
						},
						onEmit: { Decided: () => undefined, DecidedAll: () => undefined, RequestedComment: () => undefined, OpenedComment: () => undefined },
					}),
					h.div
						.attrs(sx(gallery.row))
						.children(h.button.attrs({ type: "button" }).on("click", Message.ClickedReset()).children("Reset")),
				),
			],
		})
	},
})

/** What agents may do in this section: collected into the docs' allow list (agent.config.ts). */
