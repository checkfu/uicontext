import { UiSchema } from "effect/ui"
import type { Html } from "effect/ui/html"
import { Schema } from "effect"
import { type ReplayField, ReplayInput } from "../../../../src/ReplayInput.ts"
import { only } from "../../../../src/Emit.ts"

const Message = UiSchema.TaggedEnum({ ReplayedWith: { run: Schema.String, values: Schema.Record(Schema.String, Schema.String) } })

// key it by the run, so another run's fields start clean; the backend replays with the values
export const ReplayWithChanges = (h: Html.H<typeof Message.Type>, run: string, fields: ReadonlyArray<ReplayField>, busy: boolean) =>
	ReplayInput(h, {
		key: run,
		props: { label: `Replay ${run} with changes`, fields, busy },
		onEmit: only({ RequestedReplay: ({ values }) => Message.ReplayedWith({ run, values }) }),
	})
