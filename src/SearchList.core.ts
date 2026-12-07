import { Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { Glyph } from "./domain/Glyph.ts"
import { localeSource } from "./locale/key.ts"
import { themeSource } from "./theme/key.ts"

// What a search list is, on any host: its items, how typing filters them, and what a pick asks
// for. The browser's view is SearchList.ts, the phone's native/SearchList.ts.

export const SearchListItem = /* @__PURE__ */ Schema.Struct({
	/** what a pick sends */
	value: Schema.String,
	label: Schema.String,
	/** a short handle before the label: "ENG-12", "#1042" */
	key: Schema.optional(Schema.String),
	/** a quieter second line: "Open · Same requester · Mon" */
	detail: Schema.optional(Schema.String),
	/** an icon before the label */
	glyph: Schema.optional(Glyph),
	disabled: Schema.optional(Schema.Boolean),
})
export type SearchListItem = typeof SearchListItem.Type

export const SearchListProps = /* @__PURE__ */ Schema.Struct({
	/** names the box and the list for screen readers: "Find a ticket" */
	label: Schema.String,
	/** every item; the list shows those that match what's typed */
	items: Schema.Array(SearchListItem),
	/** the picked item, marked with a check, for a pick a button confirms */
	selected: Schema.optional(Schema.NullOr(Schema.String)),
	placeholder: Schema.optional(Schema.String),
	/** "none": the app filters, on `Searched`, and passes the items to show */
	filter: Schema.optional(Schema.Literals(["contains", "none"])),
	/** what the list says when nothing is left; "No results for “…”" by default */
	empty: Schema.optional(Schema.String),
	/** this list's id for agents, unique on the page */
	agentId: Schema.optional(Schema.String),
})
export type SearchListProps = typeof SearchListProps.Type

export const SearchListEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** the text in the box changed */
	Searched: { query: Schema.String },
	/** the person or an agent picked an item, by click or Enter */
	Picked: { value: Schema.String },
})

export const SearchListMessage = /* @__PURE__ */ UiSchema.TaggedEnum({ Typed: { query: Schema.String }, Picked: { value: Schema.String } })

/** The items whose key, label or detail hold the text, case ignored. */
export const searchListMatches = (items: ReadonlyArray<SearchListItem>, query: string) => {
	const needle = query.trim().toLocaleLowerCase()
	return needle === "" ? items : items.filter((i) => [i.key, i.label, i.detail].some((s) => s !== undefined && s.toLocaleLowerCase().includes(needle)))
}

/** The items the list shows: all of them when the app filters, else those that match. */
export const shownOf = (model: { readonly query: string }, props: SearchListProps) => (props.filter === "none" ? props.items : searchListMatches(props.items, model.query))

const SearchListDefinition = /* @__PURE__ */ Component.define({
	name: "SearchList",
	props: SearchListProps,
	model: Schema.Struct({ query: Schema.String }),
	message: SearchListMessage,
	events: SearchListEvents,
	reads: { locale: localeSource, theme: themeSource },
})

/** The search list with no view: hosts finish it with `Html.component(SearchListLogic)` or `Native.component(SearchListLogic)`. */
export const SearchListLogic = SearchListDefinition.logic({
	init: () => ({ query: "" }),
	update: ($, message) =>
		SearchListMessage.match(message, {
			Typed: ({ query }) => $.evolve({ query }).emit(SearchListEvents.Searched({ query })),
			Picked: ({ value }) => ($.props.items.some((i) => i.value === value && i.disabled !== true) ? $.emit(SearchListEvents.Picked({ value })) : $.model),
		}),
})
