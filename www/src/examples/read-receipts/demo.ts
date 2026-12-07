import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema } from "effect"
import { Bubble, BubbleGroup } from "../../../../src/Messaging.ts"
import { DeliveryStatus, Receipt, SeenBy } from "../../../../src/ReadReceipts.ts"
import { sx } from "../../../../src/Sx.ts"
import { space } from "../../../../src/tokens.stylex.ts"

export const example = {
	title: "Read receipts",
	description: "Your last message says where it's got to; in a group, faces under the last message each person read. Retry walks it from Sending… to Read.",
	order: 1,
	uses: "messaging",
}

const styles = stylex.create({
	thread: { display: "flex", flexDirection: "column", gap: space.lg, width: "min(100%, 34rem)" },
	group: { display: "flex", flexDirection: "column", gap: 0 },
})

const Message = UiSchema.TaggedEnum({ ClickedRetry: {}, Advanced: {} })
const steps: ReadonlyArray<DeliveryStatus> = ["failed", "sending", "sent", "delivered", "read"]

// stands in for the server: each step arrives a moment after the last
const Wait = Command.make("example/WaitForReceipt", { args: {}, mode: "switch" }, () => Effect.sleep(900).pipe(Effect.as(Message.Advanced())))

export const Receipts = Html.component({
	name: "Receipts",
	model: Schema.Struct({ status: DeliveryStatus }),
	message: Message,
}).make({
	init: () => ({ status: "failed" as const }),
	update: {
		ClickedRetry: ($) => $.evolve({ status: "sending" }).run(Wait.make({})),
		Advanced: ($) => {
			const next = steps[steps.indexOf($.model.status) + 1]
			return next === undefined ? $.model : next === "read" ? $.evolve({ status: next }) : $.evolve({ status: next }).run(Wait.make({}))
		},
	},
	view: (h, model) =>
		h.div.attrs(sx(styles.thread)).children(
			h.div.attrs(sx(styles.group)).children(
				BubbleGroup(h, { children: [Bubble(h, { text: "Can you send me the Halcyon numbers before the call?" })] }),
			),
			h.div.attrs(sx(styles.group)).children(
				BubbleGroup(h, { mine: true, children: [Bubble(h, { mine: true, text: "Here they are: pilot at 40 seats, $18k a year." })] }),
				Receipt(h, { status: model.status, at: "2026-12-01T14:41:00Z", timeZone: "UTC", onRetry: Message.ClickedRetry() }),
			),
			h.div.attrs(sx(styles.group)).children(
				BubbleGroup(h, { mine: true, children: [Bubble(h, { mine: true, text: "Posting the plan in #pilots for everyone." })] }),
				SeenBy(h, { people: [{ id: "ben", name: "Ben Okafor" }, { id: "mira", name: "Mira Patel" }, { id: "scout", name: "Scout", kind: "agent" }, { id: "lea", name: "Léa Martin" }] }),
			),
		),
})
