import { Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { choiceItems, NONE } from "./Detail.core.ts"
import { digitPick } from "./ChoicePicker.core.ts"
import { FieldShortcut, Property, Value } from "./domain/Record.ts"
import { editorOf, formatValue, isEmpty, optionOf, picksMany } from "./domain/RecordQuery.ts"
import { localeSource } from "./locale/key.ts"
import { themeSource } from "./theme/key.ts"

// Property Pickers: a record's fields as buttons that pick their values, either as a row of chips
// (a create dialog's) or as borderless rows (a side panel's). Every field opens the same menu, with
// its choices numbered for a digit pick, the current one ticked and "No …" first; a date opens the
// calendar. Hosts draw it: src/PropertyPickers.ts in the browser, src/native/PropertyPickers.ts on
// a phone.

/** The empty choice's value in the menu ("No assignee"); it picks null. */
export { NONE }

export const PropertyPickersProps = /* @__PURE__ */ Schema.Struct({
	/** names the group for screen readers: "Properties" */
	label: Schema.String,
	/** the fields, in the order they show; select, person, multi-select, relation and date ones pick */
	fields: Schema.Array(Property),
	/** each field's value, by key; a missing one is empty */
	values: Schema.Record(Schema.String, Value),
	/** "chips" (the default), a row of pills for a create dialog; "rows", borderless rows for a side panel */
	look: Schema.optional(Schema.Literals(["chips", "rows"])),
	/** one word an empty chip shows, by key: { assignee: "Assign" }; the field's label by default */
	prompts: Schema.optional(Schema.Record(Schema.String, Schema.String)),
	/** the keys that open a field's menu, shown in its search: [{ key: "s", field: "status" }] */
	shortcuts: Schema.optional(Schema.Array(FieldShortcut)),
	/** today, for a date's calendar; the device's by default */
	today: Schema.optional(Schema.String),
	locale: Schema.optional(Schema.String),
	/** nothing can change: the values show, the buttons don't open */
	disabled: Schema.optional(Schema.Boolean),
})
export type PropertyPickersProps = typeof PropertyPickersProps.Type

export const PropertyPickersModel = /* @__PURE__ */ Schema.Struct({
	/** the field whose menu is open */
	open: Schema.NullOr(Schema.String),
	query: Schema.String,
})
export type PropertyPickersModel = typeof PropertyPickersModel.Type

export const PropertyPickersMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	OpenedField: { key: Schema.String },
	ClosedMenu: {},
	TypedQuery: { query: Schema.String },
	PickedChoice: { value: Schema.String, checked: Schema.optional(Schema.Boolean) },
	PickedDate: { key: Schema.String, value: Schema.NullOr(Schema.String) },
})
export type PropertyPickersMessage = typeof PropertyPickersMessage.Type

export const PropertyPickersEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** a field's new value: store it and pass it back in `values` */
	RequestedChange: { key: Schema.String, value: Value },
})

/** Whether a field picks from the menu, from a calendar, or only shows its value. */
export const pickerOf = (field: Property): "menu" | "date" | "none" =>
	field.readOnly !== undefined ? "none" : field.kind === "date" ? "date" : editorOf(field) === "menu" ? "menu" : "none"

/** The menu's choices for a field: "No …" first when it holds a single value, the current one ticked, each with its glyph. */
export const pickerItems = (field: Property, value: Value) =>
	choiceItems(field, value, NONE).map((item) => {
		const glyph = item.glyph ?? optionOf(field, item.value)?.glyph
		return glyph === undefined ? item : { ...item, glyph }
	})

/** What a field's button says: its value, or the prompt while it's empty. */
export const pickerWords = (props: PropertyPickersProps, field: Property, locale?: string): { readonly text: string; readonly empty: boolean } => {
	const value = props.values[field.key] ?? null
	return isEmpty(value)
		? { text: props.prompts?.[field.key] ?? field.label, empty: true }
		: { text: formatValue(field, value, locale), empty: false }
}

/**
 * What a field's button is named: "Priority: High", or "Priority: No priority" while empty. A prompt shown in
 * its place leads the name, as speech input hears it: "Assign, No assignee". `none` names an empty field
 * with no words of its own.
 */
export const pickerName = (props: PropertyPickersProps, field: Property, none: string, locale?: string): string => {
	const words = pickerWords(props, field, locale)
	if (!words.empty) return `${field.label}: ${words.text}`
	const empty = field.empty ?? none
	return words.text === field.label ? `${field.label}: ${empty}` : `${words.text}, ${empty}`
}

const fieldOf = (props: PropertyPickersProps, key: string | null) => (key === null ? undefined : props.fields.find((f) => f.key === key))

const closed = { open: null, query: "" } as const

const PropertyPickersDefinition = /* @__PURE__ */ Component.define({
	name: "PropertyPickers",
	props: PropertyPickersProps,
	model: PropertyPickersModel,
	message: PropertyPickersMessage,
	events: PropertyPickersEvents,
	reads: { locale: localeSource, theme: themeSource },
})

/** The pickers with no view; hosts finish them with their own. */
export const PropertyPickersLogic = /* @__PURE__ */ PropertyPickersDefinition.logic({
	init: () => closed,
	update: ($, message) => {
		const props = $.props
		const pick = (value: string, checked: boolean | undefined) => {
			const field = fieldOf(props, $.model.open)
			if (field === undefined) return $.evolve(closed)
			const current = props.values[field.key] ?? null
			if (picksMany(field)) {
				const list = Array.isArray(current) ? current : []
				const next = checked === false || (checked === undefined && list.includes(value)) ? list.filter((v) => v !== value) : [...list, value]
				// a field that holds several stays open to tick another
				return $.evolve({ query: "" }).emit(PropertyPickersEvents.RequestedChange({ key: field.key, value: next }))
			}
			const choice = value === NONE ? null : value
			const next: Value = field.kind === "relation" ? (choice === null ? [] : [choice]) : choice
			return $.evolve(closed).emit(PropertyPickersEvents.RequestedChange({ key: field.key, value: next }))
		}
		return PropertyPickersMessage.match(message, {
			OpenedField: ({ key }) => {
				const field = fieldOf(props, key)
				return props.disabled === true || field === undefined || pickerOf(field) !== "menu" ? $.model : $.evolve({ open: key, query: "" })
			},
			ClosedMenu: () => ($.model.open === null ? $.model : $.evolve(closed)),
			TypedQuery: ({ query }) => {
				const field = fieldOf(props, $.model.open)
				if (field === undefined) return $.model
				// a digit typed into the empty search picks that choice: 1 is the first, 0 the empty one
				const value = digitPick(pickerItems(field, props.values[field.key] ?? null), NONE, $.model.query, query)
				return value === undefined ? $.evolve({ query }) : pick(value, undefined)
			},
			PickedChoice: ({ value, checked }) => pick(value, checked),
			PickedDate: ({ key, value }) =>
				props.disabled === true || (props.values[key] ?? null) === value ? $.model : $.emit(PropertyPickersEvents.RequestedChange({ key, value })),
		})
	},
})

/** The choices a search keeps, by label. */
export const foundItems = <I extends { readonly label: string }>(items: ReadonlyArray<I>, query: string) => {
	const q = query.trim().toLocaleLowerCase()
	return q === "" ? items : items.filter((i) => i.label.toLocaleLowerCase().includes(q))
}
