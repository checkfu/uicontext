import { Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { Glyph } from "./domain/Glyph.ts"
import { localeSource } from "./locale/key.ts"
import { themeSource } from "./theme/key.ts"

// The property picker with no view: its choices, what it asks of the caller, and whether it's open
// and what's typed. The browser's Combobox draws it as a filtered dropdown, native's as a sheet.

export const ComboboxOption = /* @__PURE__ */ Schema.Struct({ value: Schema.String, label: Schema.String, glyph: Glyph })
export type ComboboxOption = typeof ComboboxOption.Type

export const ComboboxMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	RequestedOpen: {},
	RequestedClose: {},
	RequestedQuery: { query: Schema.String },
	Highlighted: { value: Schema.NullOr(Schema.String) },
	PickedOption: { value: Schema.String },
})

export const ComboboxEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** the person or an agent picked an option; store its value and pass it back as `selected` */
	RequestedChange: { value: Schema.String },
})

export const ComboboxProps = /* @__PURE__ */ Schema.Struct({
	/** this picker's id for agents, unique on the page: "issue-ENG-12-status" */
	agentId: Schema.optional(Schema.String),
	/**
	 * false when the picker sits inside a component whose own contract already exposes this value
	 * (a list's cell editor): the picker then registers no contract, so agents see one entry, not two
	 */
	agent: Schema.optional(Schema.Boolean),
	/** what the property is, for the filter's placeholder and screen readers: "Status" */
	name: Schema.String,
	/** The choices, each with a value, a label and a glyph. */
	options: Schema.Array(ComboboxOption),
	/** The picked option's value, or null for none. The caller keeps it. */
	selected: Schema.NullOr(Schema.String),
	/** shown on the button when nothing is selected */
	empty: ComboboxOption,
	/** an icon-only button (a row in a list), or the full row with its label (a properties panel) */
	iconOnly: Schema.optional(Schema.Boolean),
	/** @deprecated Use `iconOnly`. */
	compact: Schema.optional(Schema.Boolean),
	/** the value can't be changed or the list opened, as when the plan or a permission rules it out */
	disabled: Schema.optional(Schema.Boolean),
	/** the list opens to show the choices, but none can be picked: someone else owns the value */
	readOnly: Schema.optional(Schema.Boolean),
})
export type ComboboxProps = typeof ComboboxProps.Type

/** The options whose label holds what's typed, ignoring case. */
export const matching = (options: ReadonlyArray<ComboboxOption>, query: string) => {
	const q = query.trim().toLowerCase()
	return q === "" ? options : options.filter((o) => o.label.toLowerCase().includes(q))
}

const ComboboxDefinition = /* @__PURE__ */ Component.define({
	name: "Picker",
	props: ComboboxProps,
	model: Schema.Struct({ open: Schema.Boolean, query: Schema.String, highlighted: Schema.NullOr(Schema.String) }),
	message: ComboboxMessage,
	events: ComboboxEvents,
	// the browser's styles come from the cascade; native reads the theme its provider shares
	reads: { locale: localeSource, theme: themeSource },
})

/** The picker with no view; hosts finish it with their own. */
export const ComboboxLogic = ComboboxDefinition.logic({
	init: () => ({ open: false, query: "", highlighted: null }),
	update: ($, message) =>
		ComboboxMessage.match(message, {
			RequestedOpen: () => ($.props.disabled === true ? $.model : $.evolve({ open: true })),
			RequestedClose: () => $.evolve({ open: false, query: "", highlighted: null }),
			RequestedQuery: ({ query }) => $.evolve({ query }),
			Highlighted: ({ value }) => $.evolve({ highlighted: value }),
			// a pick closes the list; it asks for a change only of a value that can change
			PickedOption: ({ value }) => {
				const closed = { open: false, query: "", highlighted: null }
				if (value === $.props.selected || $.props.readOnly === true || $.props.disabled === true) {
					return $.model.open ? $.evolve(closed) : $.model
				}
				const change = ComboboxEvents.RequestedChange({ value })
				return $.model.open ? $.evolve(closed).emit(change) : $.emit(change)
			},
		}),
})

/** @deprecated Use `ComboboxOption`. */
export const PickerOption = ComboboxOption
/** @deprecated Use `ComboboxOption`. */
export type PickerOption = ComboboxOption
/** @deprecated Use `ComboboxProps`. */
export const PickerProps = ComboboxProps
/** @deprecated Use `ComboboxProps`. */
export type PickerProps = ComboboxProps
/** @deprecated Use `ComboboxEvents`. */
export const PickerEvents = ComboboxEvents
/** @deprecated Use `ComboboxLogic`. */
export const PickerLogic = ComboboxLogic
