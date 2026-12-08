import { Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { directionSource, inlineKey, readingDirection } from "./direction/key.ts"
import { localeSource } from "./locale/key.ts"
import { themeSource } from "./theme/key.ts"

// What to be told about, and where, on any host: a row per event in groups, a channel per column, a
// box where they cross, a box per channel for all of it, locked boxes, channels not set up yet, and
// how often each channel sends. The browser draws it as a table in ./NotificationMatrix.ts, a phone
// as rows of boxes in ./native/NotificationMatrix.ts.

export const NotifyChannel = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	/** Not set up: why, and what to do. "Connect a chat app in Integrations". */
	unavailable: Schema.optional(Schema.String),
	/** How often it can send, the first by default: "Right away", "Daily digest". */
	cadences: Schema.optional(Schema.Array(Schema.String)),
})
export type NotifyChannel = typeof NotifyChannel.Type

export const NotifyEvent = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	label: Schema.String,
	hint: Schema.optional(Schema.String),
	/** Channels this always goes to, and why: { email: "Security mail always sends" }. */
	locked: Schema.optional(Schema.Record(Schema.String, Schema.String)),
})
export type NotifyEvent = typeof NotifyEvent.Type

export const NotifyGroup = /* @__PURE__ */ Schema.Struct({ name: Schema.String, events: Schema.Array(NotifyEvent) })
export type NotifyGroup = typeof NotifyGroup.Type

/** By event id, the channel ids it goes to. */
export const NotifyValue = /* @__PURE__ */ Schema.Record(Schema.String, Schema.Array(Schema.String))
export type NotifyValue = typeof NotifyValue.Type

export const NotificationMatrixProps = /* @__PURE__ */ Schema.Struct({
	/** What it sets: "Notifications". */
	label: Schema.String,
	channels: Schema.Array(NotifyChannel),
	groups: Schema.Array(NotifyGroup),
	value: NotifyValue,
	/** By channel id, how often it sends: one of its `cadences`. */
	cadence: Schema.optional(Schema.Record(Schema.String, Schema.String)),
	/** Starts the ids inside it, unique on the page; "notify" by default. */
	id: Schema.optional(Schema.String),
})
export type NotificationMatrixProps = typeof NotificationMatrixProps.Type

export const NotificationMatrixModel = /* @__PURE__ */ Schema.Struct({
	value: NotifyValue,
	cadence: Schema.Record(Schema.String, Schema.String),
	/** the box that's the tab stop, as `boxKey` names it */
	at: Schema.String,
})
export type NotificationMatrixModel = typeof NotificationMatrixModel.Type

export const NotificationMatrixEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** A box, a channel or a cadence changed. */
	RequestedChange: { value: NotifyValue, cadence: Schema.Record(Schema.String, Schema.String) },
})

export const NotificationMatrixMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ToggledCell: { event: Schema.String, channel: Schema.String },
	ToggledChannel: { channel: Schema.String },
	PickedCadence: { channel: Schema.String, cadence: Schema.String },
	PressedKey: { key: Schema.String, event: Schema.String, channel: Schema.String },
	FocusedCell: { event: Schema.String, channel: Schema.String },
	PressedLocked: {},
})

export const boxKey = (event: string, channel: string) => `${event}|${channel}`

const eventsOf = (groups: ReadonlyArray<NotifyGroup>) => groups.flatMap((g) => g.events)

/** Whether a channel is on for every event, none, or some ("mixed"); locked boxes don't count. */
export const channelState = (groups: ReadonlyArray<NotifyGroup>, value: NotifyValue, channel: string): "on" | "off" | "mixed" => {
	const free = eventsOf(groups).filter((e) => e.locked?.[channel] === undefined)
	const on = free.filter((e) => (value[e.id] ?? []).includes(channel)).length
	return on === 0 ? "off" : on === free.length ? "on" : "mixed"
}

/** The value with one box ticked or not. */
export const setCell = (value: NotifyValue, event: string, channel: string, on: boolean): NotifyValue => {
	const now = value[event] ?? []
	const next = on ? (now.includes(channel) ? now : [...now, channel]) : now.filter((c) => c !== channel)
	return { ...value, [event]: next }
}

/** Whether a box shows ticked: locked boxes always are, a channel not set up never is. */
export const cellOn = (value: NotifyValue, event: NotifyEvent, channel: NotifyChannel): boolean =>
	channel.unavailable === undefined && (event.locked?.[channel.id] !== undefined || (value[event.id] ?? []).includes(channel.id))

/** How often a channel sends now: the one picked, else its first. */
export const cadenceOf = (cadence: Readonly<Record<string, string>>, channel: NotifyChannel): string | undefined =>
	cadence[channel.id] ?? channel.cadences?.[0]

/** Whether any channel offers a choice of how often. */
export const hasCadence = (channels: ReadonlyArray<NotifyChannel>) => channels.some((c) => (c.cadences ?? []).length > 1)

/** Whether any box is locked on. */
export const hasLocks = (groups: ReadonlyArray<NotifyGroup>) => eventsOf(groups).some((e) => Object.keys(e.locked ?? {}).length > 0)

const NotificationMatrixDefinition = /* @__PURE__ */ Component.define({
	name: "NotificationMatrix",
	props: NotificationMatrixProps,
	model: NotificationMatrixModel,
	message: NotificationMatrixMessage,
	events: NotificationMatrixEvents,
	reads: { locale: localeSource, direction: directionSource, theme: themeSource },
})

/** The matrix with no view: `Html.component(NotificationMatrixLogic)` or `Native.component(NotificationMatrixLogic)` draws it. */
export const NotificationMatrixLogic = /* @__PURE__ */ NotificationMatrixDefinition.logic({
	init: ({ props }) => {
		const first = props.groups[0]?.events[0]?.id ?? ""
		const channel = props.channels.find((c) => c.unavailable === undefined)?.id ?? ""
		// locked boxes are on whatever the value says
		let value = props.value
		for (const e of eventsOf(props.groups)) for (const c of Object.keys(e.locked ?? {})) value = setCell(value, e.id, c, true)
		return { value, cadence: props.cadence ?? {}, at: boxKey(first, channel) }
	},
	update: {
		ToggledCell: ($, { event, channel }) => {
			const e = eventsOf($.props.groups).find((x) => x.id === event)
			const ch = $.props.channels.find((c) => c.id === channel)
			if (e === undefined || ch === undefined || ch.unavailable !== undefined || e.locked?.[channel] !== undefined) return $.model
			const value = setCell($.model.value, event, channel, !($.model.value[event] ?? []).includes(channel))
			return $.evolve({ value, at: boxKey(event, channel) }).emit(NotificationMatrixEvents.RequestedChange({ value, cadence: $.model.cadence }))
		},
		ToggledChannel: ($, { channel }) => {
			const ch = $.props.channels.find((c) => c.id === channel)
			if (ch === undefined || ch.unavailable !== undefined) return $.model
			// mixed or off turns it all on; on turns it all off
			const on = channelState($.props.groups, $.model.value, channel) !== "on"
			let value = $.model.value
			for (const e of eventsOf($.props.groups)) if (e.locked?.[channel] === undefined) value = setCell(value, e.id, channel, on)
			return $.evolve({ value }).emit(NotificationMatrixEvents.RequestedChange({ value, cadence: $.model.cadence }))
		},
		PickedCadence: ($, { channel, cadence }) => {
			const ch = $.props.channels.find((c) => c.id === channel)
			if (ch === undefined || !(ch.cadences ?? []).includes(cadence)) return $.model
			const next = { ...$.model.cadence, [channel]: cadence }
			return $.evolve({ cadence: next }).emit(NotificationMatrixEvents.RequestedChange({ value: $.model.value, cadence: next }))
		},
		PressedLocked: ($) => $.model,
		FocusedCell: ($, { event, channel }) => $.evolve({ at: boxKey(event, channel) }),
		// the arrows move the tab stop; the browser moves focus after it
		PressedKey: ($, { key, event, channel }) => {
			const events = eventsOf($.props.groups)
			const channels = $.props.channels.filter((c) => c.unavailable === undefined)
			const r = events.findIndex((e) => e.id === event)
			const c = channels.findIndex((x) => x.id === channel)
			const k = inlineKey(key, readingDirection($.reads))
			const to =
				k === "ArrowDown" ? [Math.min(events.length - 1, r + 1), c]
				: k === "ArrowUp" ? [Math.max(0, r - 1), c]
				: k === "ArrowRight" ? [r, Math.min(channels.length - 1, c + 1)]
				: k === "ArrowLeft" ? [r, Math.max(0, c - 1)]
				: k === "Home" ? [r, 0]
				: k === "End" ? [r, channels.length - 1]
				: null
			if (to === null) return $.model
			const e = events[to[0]!]
			const ch = channels[to[1]!]
			return e === undefined || ch === undefined ? $.model : $.evolve({ at: boxKey(e.id, ch.id) })
		},
	},
})
