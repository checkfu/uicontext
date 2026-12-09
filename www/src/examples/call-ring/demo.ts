import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { CallRing, RingDirection, RingStatus } from "../../../../src/CallRing.ts"
import { sx } from "../../../../src/Sx.ts"
import { space } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({ stage: { display: "grid", justifyItems: "center", gap: space.md } })

const Message = UiSchema.TaggedEnum({ Moved: { direction: RingDirection, status: RingStatus, video: Schema.Boolean } })

// Call Ben: it rings, Cancel stops it. He calls back on video; Decline, then Call again.
export const RingBen = Html.component({
	name: "RingBen",
	model: Schema.Struct({ direction: RingDirection, status: RingStatus, video: Schema.Boolean }),
	message: Message,
}).make({
	init: () => ({ direction: "incoming" as const, status: "ringing" as const, video: true }),
	update: { Moved: ($, next) => $.evolve(next) },
	view: (h, model) =>
		h.div.attrs(sx(styles.stage)).children(CallRing(h, {
			key: `${model.direction}:${model.status}`,
			props: { direction: model.direction, person: { id: "ben", name: "Ben Okafor" }, video: model.video, status: model.status },
			onEmit: {
				RequestedAccept: () => Message.Moved({ direction: "outgoing", status: "ringing", video: model.video }),
				RequestedDecline: () => Message.Moved({ direction: "incoming", status: "missed", video: model.video }),
				RequestedCancel: () => Message.Moved({ direction: "outgoing", status: "missed", video: model.video }),
				RequestedCallAgain: () => Message.Moved({ direction: "outgoing", status: "ringing", video: false }),
				RequestedMessage: () => Message.Moved({ direction: "incoming", status: "ringing", video: true }),
				RequestedDismiss: () => Message.Moved({ direction: "incoming", status: "ringing", video: true }),
			},
		})),
})

export const example = { title: "Call Ring", uses: "domain" }
