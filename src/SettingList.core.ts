import { Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { Outcome, pendingOf, refusalOf } from "./domain/Outcome.ts"
import { localeSource } from "./locale/key.ts"
import { themeSource } from "./theme/key.ts"

// What a setting list is, on any host: its rows, what a switch or a choice asks the app for, and
// when a row can change. The browser's view is SettingList.ts, the phone's native/SettingList.ts.
// Controlled: a change asks (`RequestedSwitch`, `RequestedChoice`), and the value comes back through props.

export const SettingItem = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	label: Schema.String,
	/** what it does */
	description: Schema.optional(Schema.String),
	/** what stops when it is off, said under the description */
	whenOff: Schema.optional(Schema.String),
	/** an on/off row */
	on: Schema.optional(Schema.Boolean),
	/** a choice row: its options and the chosen value */
	options: Schema.optional(Schema.Array(Schema.Struct({ value: Schema.String, label: Schema.String }))),
	value: Schema.optional(Schema.String),
	/**
	 * a row that opens its own page: it shows `summary` ("Team chat, #eng-alerts") and a ›, and a press
	 * asks with `RequestedOpen`
	 */
	opens: Schema.optional(Schema.Boolean),
	/** what the opened page holds, in a few words: "Daily at 9:00 on weekdays" */
	summary: Schema.optional(Schema.String),
	/** a dot before an opening row's summary: set up and working, not set up, or needs a look */
	status: Schema.optional(Schema.Literals(["on", "off", "attention"])),
	/** why it can't change here; absent when it can */
	readOnly: Schema.optional(Schema.String),
	/**
	 * the app's answer to this row's last request (`RequestedSwitch` or `RequestedChoice`; its request
	 * id is the row's id). Pending marks the row busy; a refusal shows its reason under it.
	 */
	outcome: Schema.optional(Outcome),
})
export type SettingItem = typeof SettingItem.Type

export const SettingListProps = /* @__PURE__ */ Schema.Struct({
	/** the list's accessible name: "Organization switches" */
	label: Schema.String,
	/** the id agents know this list by; `settings:<label>` by default */
	agentId: Schema.optional(Schema.String),
	/** the rows: each a switch or a choice, with its description and state */
	items: Schema.Array(SettingItem),
	/** why nothing in the list can change here, said once above it: "Only the Owner can change these." */
	readOnly: Schema.optional(Schema.String),
})
export type SettingListProps = typeof SettingListProps.Type

export const SettingListMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	Toggled: { id: Schema.String, on: Schema.Boolean },
	Picked: { id: Schema.String, value: Schema.String },
})
/** The browser's messages and a phone's: a phone opens a choice row's options in a sheet. */
export const SettingListCoreMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	Toggled: { id: Schema.String, on: Schema.Boolean },
	Picked: { id: Schema.String, value: Schema.String },
	OpenedChoice: { id: Schema.String },
	ClosedChoice: {},
	PressedOpen: { id: Schema.String },
})
export type SettingListCoreMessage = typeof SettingListCoreMessage.Type

export const SettingListEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** turn a row's switch on or off */
	RequestedSwitch: { id: Schema.String, on: Schema.Boolean },
	/** choose a value for a choice row */
	RequestedChoice: { id: Schema.String, value: Schema.String },
	/** open an opening row's page */
	RequestedOpen: { id: Schema.String },
})

export const valueOf = (item: SettingItem): string =>
	item.opens === true ? (item.summary ?? "") : item.options === undefined ? (item.on === true ? "on" : "off") : (item.value ?? "")

export const editable = (props: SettingListProps, item: SettingItem | undefined) =>
	props.readOnly === undefined && item !== undefined && item.readOnly === undefined && pendingOf(item.outcome) === null

export const targetOf = (props: SettingListProps, id: string) => {
	const item = props.items.find((i) => i.id === id)
	return item === undefined ? null : { id: item.id, value: valueOf(item) }
}

export const problem = (props: SettingListProps, id: string, kind: "switch" | "choice", value: string | undefined) => {
	const item = props.items.find((i) => i.id === id)
	if (item === undefined) {
		return `There's no setting ${id}.`
	}
	if (item.opens === true) {
		return `${item.label} opens its own page; it has no value to set here.`
	}
	if ((item.options === undefined) !== (kind === "switch")) {
		return kind === "switch" ? `${item.label} is a choice: use Picked.` : `${item.label} is on or off: use Toggled.`
	}
	if (value !== undefined && item.options?.some((o) => o.value === value) !== true) {
		return `${item.label} has no option ${value}.`
	}
	return props.readOnly ?? item.readOnly
}

export const settledAt = (props: SettingListProps, id: string, value: string) => {
	const item = props.items.find((i) => i.id === id)
	return item === undefined || (valueOf(item) === value && pendingOf(item.outcome) === null) || refusalOf(item.outcome) !== null
}

export const SettingListModel = /* @__PURE__ */ Schema.Struct({
	/** the choice row whose options a phone shows in a sheet */
	choosing: Schema.NullOr(Schema.String),
})
export type SettingListModel = typeof SettingListModel.Type

const SettingListDefinition = /* @__PURE__ */ Component.define({
	name: "SettingList",
	props: SettingListProps,
	model: SettingListModel,
	message: SettingListCoreMessage,
	events: SettingListEvents,
	reads: { locale: localeSource, theme: themeSource },
})

/** The setting list with no view: hosts finish it with `Html.component(SettingListLogic)` or `Native.component(SettingListLogic)`. */
export const SettingListLogic = SettingListDefinition.logic({
	init: () => ({ choosing: null }),
	update: ($, message) =>
		SettingListCoreMessage.match(message, {
			Toggled: ({ id, on }) => {
				const item = $.props.items.find((i) => i.id === id)
				return item !== undefined && editable($.props, item) && item.options === undefined && item.opens !== true && item.on !== on
					? $.emit(SettingListEvents.RequestedSwitch({ id, on }))
					: $.model
			},
			Picked: ({ id, value }) => {
				const item = $.props.items.find((i) => i.id === id)
				const asks = item !== undefined && editable($.props, item) && item.options?.some((o) => o.value === value) === true && item.value !== value
				// a pick closes a phone's sheet of options
				if ($.model.choosing === null) return asks ? $.emit(SettingListEvents.RequestedChoice({ id, value })) : $.model
				return asks ? $.evolve({ choosing: null }).emit(SettingListEvents.RequestedChoice({ id, value })) : $.evolve({ choosing: null })
			},
			OpenedChoice: ({ id }) => {
				const item = $.props.items.find((i) => i.id === id)
				return item?.options === undefined || !editable($.props, item) ? $.model : $.evolve({ choosing: id })
			},
			ClosedChoice: () => ($.model.choosing === null ? $.model : $.evolve({ choosing: null })),
			// an opening row opens even where its settings are read-only: its page says why
			PressedOpen: ({ id }) => ($.props.items.some((i) => i.id === id && i.opens === true) ? $.emit(SettingListEvents.RequestedOpen({ id })) : $.model),
		}),
})
