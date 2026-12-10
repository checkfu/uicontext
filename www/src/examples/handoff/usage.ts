import { UiSchema } from "effect/ui"
import type { Html } from "effect/ui/html"
import { Schema } from "effect"
import type { Outcome } from "../../../../src/domain/Outcome.ts"
import { Handoff, HandoffAsk, type HandoffOffer } from "../../../../src/Handoff.ts"

const Message = UiSchema.TaggedEnum({ RequestedHand: { request: Schema.String, ask: HandoffAsk } })

// your app lists what each connected app offers, sends the hand, and answers it through `outcome`
export const HandToAgent = (h: Html.H<typeof Message.Type>, offers: ReadonlyArray<HandoffOffer>, outcome: Outcome | null) =>
	Handoff(h, {
		props: { id: "ENG-42", offers, repositories: ["web", "api"], outcome },
		onEmit: { RequestedHand: ({ request, ...ask }) => Message.RequestedHand({ request, ask }) },
	})
