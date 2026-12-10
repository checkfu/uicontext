import { Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { formatDate, type IsoDate, IsoDateTime } from "./dates/DateMath.ts"
import { localeSource } from "./locale/key.ts"
import { themeSource } from "./theme/key.ts"

// Triage's decisions, on any host: accept, decline, mark as a duplicate, or snooze the item in front
// of you. Accept and Decline open a window for a comment and whether to follow updates; Snooze opens
// the snooze picker; Mark as duplicate asks the app for its own search. Which window is open is the
// app's (a decision also asks to close it). In the browser Shift+1, Shift+2, Shift+3 and H work from
// anywhere on the page, unless `shortcuts` is off.
// The browser draws it in ./TriageActions.ts, a phone in ./native/TriageActions.ts.

export const TriagePanel = /* @__PURE__ */ Schema.Literals(["accept", "decline", "snooze"])
export type TriagePanel = typeof TriagePanel.Type

export const TriageAction = /* @__PURE__ */ Schema.Literals(["accept", "decline", "duplicate", "snooze"])
export type TriageAction = typeof TriageAction.Type

export const TriageSnoozePreset = /* @__PURE__ */ Schema.Struct({ label: Schema.String, words: Schema.optional(Schema.String), until: Schema.optional(IsoDateTime) })

export const TriageActionsProps = /* @__PURE__ */ Schema.Struct({
	/** what's being triaged, for the windows' titles: "LAB-148 Export drops the last row" */
	subject: Schema.String,
	/** the window that's open; the app keeps it and follows `RequestedPanel` */
	open: Schema.optional(Schema.NullOr(TriagePanel)),
	/** now, on the person's clock; leave it out and there's no Snooze */
	now: Schema.optional(IsoDateTime),
	/** when a snoozed item comes back: Snooze shows the day */
	snoozedUntil: Schema.optional(Schema.NullOr(IsoDateTime)),
	/** the snooze picker's quick picks; the kit's by default */
	presets: Schema.optional(Schema.Array(TriageSnoozePreset)),
	/** the item can't be marked as a duplicate here */
	noDuplicate: Schema.optional(Schema.Boolean),
	/** whether Follow updates starts on; on by default */
	subscribe: Schema.optional(Schema.Boolean),
	/** whether Shift+1, Shift+2, Shift+3 and H work from anywhere on the page; on by default */
	shortcuts: Schema.optional(Schema.Boolean),
	/** a decision is on its way: the buttons wait */
	busy: Schema.optional(Schema.Boolean),
	locale: Schema.optional(Schema.String),
})
export type TriageActionsProps = typeof TriageActionsProps.Type

export const TriageActionsModel = /* @__PURE__ */ Schema.Struct({
	note: Schema.String,
	subscribe: Schema.NullOr(Schema.Boolean),
	snoozeText: Schema.String,
})

export const TriageActionsMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	PressedAction: { action: TriageAction },
	ChangedOpen: { open: Schema.Boolean },
	EditedNote: { text: Schema.String },
	ToggledSubscribe: { on: Schema.Boolean },
	PressedConfirm: {},
	TypedSnooze: { text: Schema.String },
	PickedSnooze: { until: IsoDateTime },
	PressedUnsnooze: {},
})

export const TriageActionsEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** open this window, or close it with null */
	RequestedPanel: { panel: Schema.NullOr(TriagePanel) },
	/** accept it, with a comment ("" for none) and whether the person follows updates */
	Accepted: { note: Schema.String, subscribe: Schema.Boolean },
	/** decline it, with the reason ("" for none) */
	Declined: { note: Schema.String, subscribe: Schema.Boolean },
	/** open the app's search for the issue this one duplicates */
	RequestedDuplicate: {},
	/** hide it until this moment, on the person's clock */
	Snoozed: { until: IsoDateTime },
	/** bring a snoozed item back now */
	Unsnoozed: {},
})

/** The longest comment a decision carries. */
export const NOTE_MAX = 2000

/** The shortcut each action shows in its tooltip. */
export const triageKeys: Readonly<Record<TriageAction, string>> = { accept: "shift+1", decline: "shift+2", duplicate: "shift+3", snooze: "h" }

/** The actions offered: Snooze only with `now`, Mark as duplicate unless `noDuplicate`. */
export const triageActions = (props: TriageActionsProps): ReadonlyArray<TriageAction> =>
	TriageAction.literals.filter((a) => (a === "snooze" ? props.now !== undefined : a === "duplicate" ? props.noDuplicate !== true : true))

/** The day a snoozed item comes back, for the Snooze button: "Dec 14". */
export const snoozedDay = (until: IsoDateTime, locale?: string) => formatDate(until.slice(0, 10) as IsoDate, locale, { month: "short", day: "numeric" })

const TriageActionsDefinition = /* @__PURE__ */ Component.define({
	name: "TriageActions",
	props: TriageActionsProps,
	model: TriageActionsModel,
	message: TriageActionsMessage,
	events: TriageActionsEvents,
	reads: { locale: localeSource, theme: themeSource },
	restore: false,
})

const fresh = { note: "", subscribe: null, snoozeText: "" }

/** Triage's decisions with no view: hosts finish it with `Html.component(TriageActionsLogic)` or `Native.component(TriageActionsLogic)`. */
export const TriageActionsLogic = /* @__PURE__ */ TriageActionsDefinition.logic({
	init: () => fresh,
	update: ($, message) => {
		const busy = $.props.busy === true
		const subscribe = $.model.subscribe ?? $.props.subscribe ?? true
		return TriageActionsMessage.match(message, {
			PressedAction: ({ action }) =>
				busy || !triageActions($.props).includes(action) ? $.model
					: action === "duplicate" ? $.emit(TriageActionsEvents.RequestedDuplicate())
					: $.evolve(fresh).emit(TriageActionsEvents.RequestedPanel({ panel: action })),
			ChangedOpen: ({ open }) => (open || $.props.open == null ? $.model : $.emit(TriageActionsEvents.RequestedPanel({ panel: null }))),
			EditedNote: ({ text }) => $.evolve({ note: text.slice(0, NOTE_MAX) }),
			ToggledSubscribe: ({ on }) => $.evolve({ subscribe: on }),
			PressedConfirm: () => {
				if (busy) return $.model
				const note = $.model.note.trim()
				return $.props.open === "accept" ? $.evolve(fresh).emit(TriageActionsEvents.Accepted({ note, subscribe }), TriageActionsEvents.RequestedPanel({ panel: null }))
					: $.props.open === "decline" ? $.evolve(fresh).emit(TriageActionsEvents.Declined({ note, subscribe }), TriageActionsEvents.RequestedPanel({ panel: null }))
					: $.model
			},
			TypedSnooze: ({ text }) => $.evolve({ snoozeText: text }),
			PickedSnooze: ({ until }) => (busy ? $.model : $.evolve(fresh).emit(TriageActionsEvents.Snoozed({ until }), TriageActionsEvents.RequestedPanel({ panel: null }))),
			PressedUnsnooze: () => (busy ? $.model : $.evolve(fresh).emit(TriageActionsEvents.Unsnoozed(), TriageActionsEvents.RequestedPanel({ panel: null }))),
		})
	},
})
