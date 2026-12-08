import { UiSchema } from "effect/ui"
import type { Html } from "effect/ui/html"
import { HeldRuns } from "../../../../src/HeldRuns.ts"
import { only } from "../../../../src/Emit.ts"

const Message = UiSchema.TaggedEnum({ RanHeld: {}, DiscardedHeld: {} })

// the backend keeps the events; pass how many, and mark it busy while a request is on its way
export const Held = (h: Html.H<typeof Message.Type>, count: number, oldest: string, busy: boolean) =>
	HeldRuns(h, {
		props: { count, oldest, busy, reason: "They arrived while the workflow was off." },
		onEmit: only({ RequestedRun: () => Message.RanHeld(), RequestedDiscard: () => Message.DiscardedHeld() }),
	})
