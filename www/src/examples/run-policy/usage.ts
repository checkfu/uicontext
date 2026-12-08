import { UiSchema } from "effect/ui"
import type { Html } from "effect/ui/html"
import { RunPolicy as Policy } from "../../../../src/domain/RunPolicy.ts"
import { RunPolicy } from "../../../../src/RunPolicy.ts"
import { only } from "../../../../src/Emit.ts"

const Message = UiSchema.TaggedEnum({ UpdatedPolicy: { policy: Policy }, TurnedOn: {} })

// keep the policy with the workflow; the backend retries, turns it off and stops runs by it
export const WorkflowPolicy = (h: Html.H<typeof Message.Type>, title: string, policy: Policy, paused: string | null) =>
	RunPolicy(h, {
		props: { label: `${title}’s runs`, policy, paused },
		onEmit: only({ RequestedPolicy: ({ policy }) => Message.UpdatedPolicy({ policy }), RequestedTurnOn: () => Message.TurnedOn() }),
	})
