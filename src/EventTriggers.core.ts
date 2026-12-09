import { Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { EventTrigger, HookApp, PollSource, TriggerAction, TriggerEvent, TriggerRequest, triggerRequestOf, TriggerSource } from "./domain/EventTrigger.ts"
import { Outcome, pendingOf } from "./domain/Outcome.ts"
import { localeSource } from "./locale/key.ts"
import { themeSource } from "./theme/key.ts"

// What starts work when an outside app has news, on any host: the triggers that stand, each with
// pause or resume, check now for a poll, its recent events and remove behind a confirmation; and a
// form to add a hook or a poll. A hook's secret shows once. The app keeps the triggers and hears
// the events; this piece only asks. The browser's view is EventTriggers.ts, the phone's
// native/EventTriggers.ts.

export { EventTrigger, HookApp, PollSource, TriggerEvent, TriggerRequest }

export const EventTriggersProps = /* @__PURE__ */ Schema.Struct({
	triggers: Schema.Array(EventTrigger),
	/** recent events, newest first; each trigger shows its own */
	events: Schema.Array(TriggerEvent),
	/** apps that can post to a hook */
	apps: Schema.Array(HookApp),
	/** connections a poll can read from; none hides Poll's fields behind a note */
	sources: Schema.Array(PollSource),
	/** ISO time, for when a poll last ran */
	now: Schema.String,
	/** the secret of the hook just made, until the person says Done; never kept elsewhere */
	made: Schema.optional(Schema.NullOr(Schema.Struct({ label: Schema.String, secret: Schema.Redacted(Schema.String) }))),
	/** the app's answer to the last ask: "add", or a trigger's id for its actions */
	outcome: Schema.optional(Schema.NullOr(Outcome)),
	locale: Schema.optional(Schema.String),
})
export type EventTriggersProps = typeof EventTriggersProps.Type

export const EventTriggersModel = /* @__PURE__ */ Schema.Struct({
	source: TriggerSource,
	app: Schema.String,
	events: Schema.String,
	pollSource: Schema.String,
	tool: Schema.String,
	every: Schema.Number,
	label: Schema.String,
	problem: Schema.NullOr(Schema.Literals(["app", "source", "tool", "label"])),
	/** the trigger whose events show */
	shown: Schema.NullOr(Schema.String),
	/** the trigger whose remove asks to confirm */
	confirming: Schema.NullOr(Schema.String),
})
export type EventTriggersModel = typeof EventTriggersModel.Type

export const EventTriggersMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	PickedSource: { source: TriggerSource },
	PickedApp: { app: Schema.String },
	TypedEvents: { text: Schema.String },
	PickedPollSource: { id: Schema.String },
	PickedTool: { tool: Schema.String },
	PickedEvery: { every: Schema.Number },
	TypedLabel: { text: Schema.String },
	ClickedAdd: {},
	ClickedAction: { id: Schema.String, action: TriggerAction },
	ClickedKeep: {},
	ConfirmedRemove: { id: Schema.String },
	ToggledEvents: { id: Schema.String },
	ClickedDone: {},
})

export const EventTriggersEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** add this trigger; for a hook, pass its secret back as `made` */
	RequestedTrigger: { request: TriggerRequest },
	/** pause, resume, check or remove a trigger; remove only after the person confirmed */
	RequestedAction: { id: Schema.String, action: TriggerAction },
	/** the person put the secret away: drop `made` */
	RequestedDismiss: {},
})

/** The form, empty: a hook from the first app, a poll from the first connection. */
export const emptyTriggerForm = (props: Pick<EventTriggersProps, "apps" | "sources">) => ({
	source: "hook" as const,
	app: props.apps[0]?.id ?? "",
	events: props.apps[0]?.events ?? "*",
	pollSource: props.sources[0]?.id ?? "",
	tool: props.sources[0]?.tools[0] ?? "",
	every: 15,
	label: "",
})

/** The ask the app is still answering, if any. */
export const busyWith = (props: EventTriggersProps) => pendingOf(props.outcome)

/** A trigger's recent events. */
export const eventsOf = (props: EventTriggersProps, id: string) => props.events.filter((e) => e.trigger === id)

const EventTriggersDefinition = /* @__PURE__ */ Component.define({
	name: "EventTriggers",
	props: EventTriggersProps,
	model: EventTriggersModel,
	message: EventTriggersMessage,
	events: EventTriggersEvents,
	reads: { locale: localeSource, theme: themeSource },
})

export const EventTriggersLogic = /* @__PURE__ */ EventTriggersDefinition.logic({
	init: ($) => ({ ...emptyTriggerForm($.props), problem: null, shown: null, confirming: null }),
	update: ($, message) =>
		EventTriggersMessage.match(message, {
			PickedSource: ({ source }) => $.evolve({ source, problem: null }),
			// a new app brings the events it usually sends
			PickedApp: ({ app }) => $.evolve({ app, events: $.props.apps.find((a) => a.id === app)?.events ?? $.model.events, problem: null }),
			TypedEvents: ({ text }) => $.evolve({ events: text }),
			PickedPollSource: ({ id }) => $.evolve({ pollSource: id, tool: $.props.sources.find((s) => s.id === id)?.tools[0] ?? "", problem: null }),
			PickedTool: ({ tool }) => $.evolve({ tool, problem: null }),
			PickedEvery: ({ every }) => $.evolve({ every }),
			TypedLabel: ({ text }) => $.evolve({ label: text, problem: $.model.problem === "label" ? null : $.model.problem }),
			ClickedAdd: () => {
				if (busyWith($.props) !== null || $.props.made != null) return $.model
				const asked = triggerRequestOf($.model, $.props.sources)
				return asked._tag === "Problem" ? $.evolve({ problem: asked.field }) : $.evolve({ ...emptyTriggerForm($.props), source: $.model.source, problem: null }).emit(EventTriggersEvents.RequestedTrigger({ request: asked.request }))
			},
			ClickedAction: ({ id, action }) => {
				if (!$.props.triggers.some((t) => t.id === id) || busyWith($.props) !== null) return $.model
				return action === "remove" ? $.evolve({ confirming: id }) : $.emit(EventTriggersEvents.RequestedAction({ id, action }))
			},
			ClickedKeep: () => $.evolve({ confirming: null }),
			ConfirmedRemove: ({ id }) =>
				$.model.confirming !== id || busyWith($.props) !== null ? $.model : $.evolve({ confirming: null, shown: $.model.shown === id ? null : $.model.shown }).emit(EventTriggersEvents.RequestedAction({ id, action: "remove" })),
			ToggledEvents: ({ id }) => $.evolve({ shown: $.model.shown === id ? null : id }),
			ClickedDone: () => ($.props.made == null ? $.model : $.emit(EventTriggersEvents.RequestedDismiss())),
		}),
})
