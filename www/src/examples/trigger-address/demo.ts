import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { TriggerAddress } from "../../../../src/TriggerAddress.ts"
import { only } from "../../../../src/Emit.ts"
import { sx } from "../../../../src/Sx.ts"
import { space } from "../../../../src/tokens.stylex.ts"

// Where two workflows listen. The webhook hasn't heard anything yet; the inbox has. New address
// asks first, then swaps in a fresh one.

const styles = stylex.create({ frame: { display: "grid", gap: space.md, maxInlineSize: "28rem" } })

const Message = UiSchema.TaggedEnum({ Renewed: {} })

export const StoreOrders = Html.component({
	name: "StoreOrdersAddress",
	model: Schema.Struct({ version: Schema.Number }),
	message: Message,
}).make({
	init: () => ({ version: 1 }),
	update: { Renewed: ($) => $.evolve({ version: (v) => v + 1 }) },
	view: (h, model) =>
		h.div.attrs(sx(styles.frame)).children(
			TriggerAddress(h, {
				key: `hook-${model.version}`,
				props: { kind: "webhook", address: `https://hooks.relay.example/w/store-orders${model.version > 1 ? `-${model.version}` : ""}`, waiting: true, rotatable: true },
				onEmit: only({ RequestedNewAddress: () => Message.Renewed() }),
			}),
			TriggerAddress(h, { key: "mail", props: { kind: "email", address: "billing-inbox@in.relay.example", last: "2 minutes ago" } }),
		),
})

export const example = { title: "Store orders" }
