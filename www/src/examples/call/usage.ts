import { UiSchema } from "effect/ui"
import type { Html } from "effect/ui/html"
import { Schema } from "effect"
import { only } from "../../../../src/Emit.ts"
import { Call, CallLayout, type CallParticipant } from "../../../../src/Call.ts"

const Message = UiSchema.TaggedEnum({
	Muted: { muted: Schema.Boolean },
	Video: { on: Schema.Boolean },
	Shared: { on: Schema.Boolean },
	Left: {},
	ChangedLayout: { layout: CallLayout },
})

export const CallBar = (h: Html.H<typeof Message.Type>, participants: ReadonlyArray<CallParticipant>, muted: boolean, startedAt: string, now: string) =>
	Call(h, {
		props: { layout: "bar", title: "#design-crit", participants, muted, video: false, sharing: false, startedAt, now },
		onEmit: only({
			RequestedMute: ({ muted }) => Message.Muted({ muted }),
			RequestedVideo: ({ on }) => Message.Video({ on }),
			RequestedShare: ({ on }) => Message.Shared({ on }),
			RequestedLeave: () => Message.Left(),
			RequestedLayout: ({ layout }) => Message.ChangedLayout({ layout }),
		}),
	})
