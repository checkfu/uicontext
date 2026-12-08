import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { only } from "../../../../src/Emit.ts"
import { Call, CallLayout } from "../../../../src/Call.ts"
import { liveRegion, sx } from "../../../../src/Sx.ts"
import { color, corner, font } from "../../../../src/tokens.stylex.ts"
import { callers } from "../_shared/chat-call.ts"
import { now } from "../_shared/chat.ts"

const styles = stylex.create({
	bar: { inlineSize: "min(100%, 17rem)" },
	stage: { blockSize: 420, inlineSize: "min(100%, 48rem)", overflow: "hidden", borderRadius: corner.card },
	left: { margin: 0, fontSize: font.sm, color: color.muted },
})

const Message = UiSchema.TaggedEnum({
	Muted: { muted: Schema.Boolean },
	Video: { on: Schema.Boolean },
	Shared: { on: Schema.Boolean },
	Left: {},
	ChangedLayout: { layout: CallLayout },
})

// Mute, camera and share; the arrows open the call full size and dock it back; Leave ends it here
export const DesignReviewCall = Html.component({
	name: "DesignReviewCall",
	model: Schema.Struct({ muted: Schema.Boolean, video: Schema.Boolean, sharing: Schema.Boolean, layout: CallLayout, left: Schema.Boolean }),
	message: Message,
}).make({
	init: () => ({ muted: false, video: false, sharing: false, layout: "bar" as const, left: false }),
	update: {
		Muted: ($, { muted }) => $.evolve({ muted }),
		Video: ($, { on }) => $.evolve({ video: on }),
		Shared: ($, { on }) => $.evolve({ sharing: on }),
		Left: ($) => $.evolve({ left: true }),
		ChangedLayout: ($, { layout }) => $.evolve({ layout }),
	},
	view: (h, model) =>
		h.div.children(
			h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.left) }).children(model.left ? "You left the call." : null),
			!model.left && h.div.attrs(sx(model.layout === "bar" ? styles.bar : styles.stage)).children(Call(h, {
				props: {
					layout: model.layout,
					title: "#design-crit",
					participants: callers.map((p) => (p.id === "maya" ? { ...p, muted: model.muted, video: model.video, sharing: model.sharing } : p)),
					muted: model.muted,
					video: model.video,
					sharing: model.sharing,
					startedAt: "2026-12-01T14:48:00Z",
					now,
				},
				onEmit: only({
					RequestedMute: ({ muted }) => Message.Muted({ muted }),
					RequestedVideo: ({ on }) => Message.Video({ on }),
					RequestedShare: ({ on }) => Message.Shared({ on }),
					RequestedLeave: () => Message.Left(),
					RequestedLayout: ({ layout }) => Message.ChangedLayout({ layout }),
				}),
			})),
		),
})

export const example = { title: "Call", uses: "domain" }
