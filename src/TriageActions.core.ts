import { Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { formatDate, type IsoDate, IsoDateTime } from "./dates/DateMath.ts"
import { NONE } from "./InlineCreate.core.ts"
import type { MenuEntry } from "./Menu.core.ts"
import { Property } from "./domain/Record.ts"
import { localeSource } from "./locale/key.ts"
import { themeSource } from "./theme/key.ts"

// Triage's decisions, on any host: accept, decline, mark as a duplicate, or snooze the item in front
// of you. Accept and Decline open a window for a comment and whether to follow updates, and Accept
// a chip per field to set as it lands (status, priority, owner); Snooze opens the snooze picker; Mark
// as duplicate asks the app for its own search, then shows the two side by side to confirm. Which window is open is the
// app's (a decision also asks to close it). In the browser Shift+1, Shift+2, Shift+3 and H work from
// anywhere on the page, unless `shortcuts` is off.
// The browser draws it in ./TriageActions.ts, a phone in ./native/TriageActions.ts.

export const TriagePanel = /* @__PURE__ */ Schema.Literals(["accept", "decline", "snooze", "duplicate"])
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
	/**
	 * the original the app's search found: with `open: "duplicate"`, a window shows the two, this one
	 * over its original, to confirm before `MarkedDuplicate`
	 */
	duplicateOf: Schema.optional(Schema.NullOr(Schema.Struct({ id: Schema.String, subject: Schema.String, meta: Schema.optional(Schema.String) }))),
	/** what this item is, under its subject in that window: "Reported by Mara · 2 days ago" */
	meta: Schema.optional(Schema.String),
	/** a chip per field in the Accept window, each picking one option: where it lands (status, priority, owner, project) */
	fields: Schema.optional(Schema.Array(Property)),
	/** where the chips start; a field left out starts on its first option, or empty when it may be */
	values: Schema.optional(Schema.Record(Schema.String, Schema.NullOr(Schema.String))),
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
	/** chips the person changed in the Accept window */
	picked: Schema.Record(Schema.String, Schema.NullOr(Schema.String)),
})
export type TriageActionsModel = typeof TriageActionsModel.Type

export const TriageActionsMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	PressedAction: { action: TriageAction },
	ChangedOpen: { open: Schema.Boolean },
	EditedNote: { text: Schema.String },
	ToggledSubscribe: { on: Schema.Boolean },
	PressedConfirm: {},
	TypedSnooze: { text: Schema.String },
	PickedSnooze: { until: IsoDateTime },
	PressedUnsnooze: {},
	PickedValue: { key: Schema.String, value: Schema.String },
})

export const TriageActionsEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** open this window, or close it with null */
	RequestedPanel: { panel: Schema.NullOr(TriagePanel) },
	/** accept it, with a comment ("" for none), whether the person follows updates, and each chip's value */
	Accepted: { note: Schema.String, subscribe: Schema.Boolean, values: Schema.Record(Schema.String, Schema.NullOr(Schema.String)) },
	/** decline it, with the reason ("" for none) */
	Declined: { note: Schema.String, subscribe: Schema.Boolean },
	/** open the app's search for the issue this one duplicates */
	RequestedDuplicate: {},
	/** mark it a duplicate of `of`, after the person compared the two */
	MarkedDuplicate: { of: Schema.String },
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

/** Every Accept chip's value now: what the person picked, over where the chips started. */
export const acceptValues = (props: TriageActionsProps, model: Pick<TriageActionsModel, "picked">): Readonly<Record<string, string | null>> => {
	const values: Record<string, string | null> = {}
	for (const field of props.fields ?? []) {
		const start = props.values?.[field.key]
		values[field.key] = field.key in model.picked ? (model.picked[field.key] ?? null) : start !== undefined ? start : field.empty === undefined ? (field.options?.[0]?.value ?? null) : null
	}
	return values
}

/** A triage row's right-click or long-press menu: the decisions offered, each with its key. Pick one and pass it to `triagePicked`. */
export const triageMenu = (props: TriageActionsProps, label: (action: TriageAction) => string): ReadonlyArray<MenuEntry> =>
	triageActions(props).map((action) => ({ _tag: "Item" as const, value: `triage:${action}`, label: label(action), ...(props.shortcuts === false ? {} : { shortcut: triageKeys[action] }) }))

/** The decision a `triageMenu` pick names, or undefined for another menu's value. */
export const triagePicked = (value: string): TriageAction | undefined => TriageAction.literals.find((a) => value === `triage:${a}`)

const fresh = { note: "", subscribe: null, snoozeText: "", picked: {} }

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
				const original = $.props.duplicateOf ?? null
				return $.props.open === "accept" ? $.evolve(fresh).emit(TriageActionsEvents.Accepted({ note, subscribe, values: acceptValues($.props, $.model) }), TriageActionsEvents.RequestedPanel({ panel: null }))
					: $.props.open === "duplicate" ? (original === null ? $.model : $.evolve(fresh).emit(TriageActionsEvents.MarkedDuplicate({ of: original.id }), TriageActionsEvents.RequestedPanel({ panel: null })))
					: $.props.open === "decline" ? $.evolve(fresh).emit(TriageActionsEvents.Declined({ note, subscribe }), TriageActionsEvents.RequestedPanel({ panel: null }))
					: $.model
			},
			TypedSnooze: ({ text }) => $.evolve({ snoozeText: text }),
			PickedSnooze: ({ until }) => (busy ? $.model : $.evolve(fresh).emit(TriageActionsEvents.Snoozed({ until }), TriageActionsEvents.RequestedPanel({ panel: null }))),
			PressedUnsnooze: () => (busy ? $.model : $.evolve(fresh).emit(TriageActionsEvents.Unsnoozed(), TriageActionsEvents.RequestedPanel({ panel: null }))),
			PickedValue: ({ key, value }) => $.evolve({ picked: { ...$.model.picked, [key]: value === NONE ? null : value } }),
		})
	},
})
