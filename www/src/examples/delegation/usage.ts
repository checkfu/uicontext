import { UiSchema } from "effect/ui"
import type { Html } from "effect/ui/html"
import { Schema } from "effect"
import type { Outcome } from "../../../../src/domain/Outcome.ts"
import { Delegation, type DelegationSession } from "../../../../src/Delegation.ts"

const Message = UiSchema.TaggedEnum({
	Delegated: { request: Schema.String },
	Prompted: { request: Schema.String, body: Schema.String },
	Stopped: { request: Schema.String },
})

// your app keeps the session and answers each request through `outcome`
export const IssueAgent = (h: Html.H<typeof Message.Type>, session: DelegationSession | null, outcome: Outcome | null) =>
	Delegation(h, {
		props: {
			id: "ENG-42",
			agent: { id: "scout", name: "Scout", kind: "agent" },
			session,
			can: ["delegate", "prompt", "stop"],
			outcome,
		},
		onEmit: {
			RequestedDelegate: ({ request }) => Message.Delegated({ request }),
			RequestedPrompt: ({ request, body }) => Message.Prompted({ request, body }),
			RequestedStop: ({ request }) => Message.Stopped({ request }),
		},
	})
