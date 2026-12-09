import { UiSchema } from "effect/ui"
import type { Html } from "effect/ui/html"
import { Schema } from "effect"
import { type EventTrigger, type HookApp, type PollSource, TriggerAction, type TriggerEvent, TriggerRequest } from "../../../../src/domain/EventTrigger.ts"
import { only } from "../../../../src/Emit.ts"
import { EventTriggers } from "../../../../src/EventTriggers.ts"

const Message = UiSchema.TaggedEnum({ AskedAdd: { request: TriggerRequest }, AskedAction: { id: Schema.String, action: TriggerAction }, PutSecretAway: {} })

// the server keeps the triggers, hears the events, and answers a new hook with its secret once
export const Triggers = (h: Html.H<typeof Message.Type>, triggers: ReadonlyArray<EventTrigger>, events: ReadonlyArray<TriggerEvent>, apps: ReadonlyArray<HookApp>, sources: ReadonlyArray<PollSource>, now: string) =>
	EventTriggers(h, {
		props: { triggers, events, apps, sources, now },
		onEmit: only({ RequestedTrigger: ({ request }) => Message.AskedAdd({ request }), RequestedAction: ({ id, action }) => Message.AskedAction({ id, action }), RequestedDismiss: () => Message.PutSecretAway() }),
	})
