import { Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { Item, Property, RecordViewEvents, ViewInput, viewOf, visibleFields } from "./domain/Record.ts"
import { filterItems, sortItems } from "./domain/RecordQuery.ts"
import { localeSource } from "./locale/key.ts"
import { themeSource } from "./theme/key.ts"

// The gallery with no view: which records show as cards, in what order, with which fields, and what
// a card asks of its host. The browser's (./Gallery.ts) and the phone's (./native/Gallery.ts) draw it.

export const GalleryProps = /* @__PURE__ */ Schema.Struct({
	/** what these records are, for screen readers and agents: "Projects" */
	label: Schema.String,
	/** the records to show as cards */
	records: Schema.Array(Item),
	/** the fields a card may show, in order; the title is the record's own */
	fields: Schema.Array(Property),
	/** how records show: `cover` is the image field, with `filter`, `sort`, `hidden` and `order` */
	view: Schema.optional(ViewInput),
	/** how many fields a card shows at most; 4 by default */
	cardFields: Schema.optional(Schema.Number),
	/** how wide a card is: small fits more in a row, large shows bigger covers; medium by default */
	size: Schema.optional(Schema.Literals(["small", "medium", "large"])),
	/** fill the cover box and crop ("cover", photos), or show the whole image ("contain", logos); cover by default */
	fit: Schema.optional(Schema.Literals(["cover", "contain"])),
	/** how tightly cards sit: `comfortable` (the default) or `compact`, with less padding and smaller gaps */
	density: Schema.optional(Schema.Literals(["comfortable", "compact"])),
	/** a last card with this label ("New project"), emitting `RequestedCreate` */
	create: Schema.optional(Schema.String),
	/** shows placeholder cards while the records load */
	loading: Schema.optional(Schema.Boolean),
	/** what to say when no card is left to show, with an optional hint */
	empty: Schema.optional(Schema.Struct({ title: Schema.String, hint: Schema.optional(Schema.String) })),
	/** the locale numbers and dates are formatted in; the browser's by default */
	locale: Schema.optional(Schema.String),
	/** this gallery's id for agents, unique on the page; `gallery:<label>` by default */
	agentId: Schema.optional(Schema.String),
})
export type GalleryProps = typeof GalleryProps.Type

// the cards come from props; the model keeps only which covers failed to load
export const GalleryModel = /* @__PURE__ */ Schema.Struct({ broken: Schema.Array(Schema.String) })
export type GalleryModel = typeof GalleryModel.Type

export const GalleryMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ActivatedRecord: { item: Schema.String },
	ClickedCreate: {},
	FailedCover: { item: Schema.String },
})

/** The record-view events: a gallery asks to open a record, or to create one. */
/** What a gallery asks of its host: to open a record, or add one from the last card. */
export const GalleryEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** open the record's page: `$.run(Router.push(AppRoute, AppRoute.Project({ params: { id: item } })))` */
	RequestedOpen: RecordViewEvents.RequestedOpen,
	/** a new record, from the `create` card */
	RequestedCreate: RecordViewEvents.RequestedCreate,
})

export const shownFields = (props: GalleryProps) =>
	visibleFields(props.fields, viewOf(props.view, "gallery"))
		.filter((p) => p.key !== props.view?.cover)
		.slice(0, Math.max(0, props.cardFields ?? 4))

/** The cards the view's filter lets through, in its order. */
export const shownRecords = (props: GalleryProps) => {
	const view = viewOf(props.view, "gallery")
	return sortItems(filterItems(props.records, view.filter, props.fields), props.fields, view.sort, props.locale)
}

export const titleOf = (item: Item) => {
	const title = item.title === "" ? "Unnamed record" : item.title
	return item.prefix === undefined ? title : `${item.prefix} ${title}`
}

const GalleryDefinition = /* @__PURE__ */ Component.define({
	name: "Gallery",
	props: GalleryProps,
	model: GalleryModel,
	message: GalleryMessage,
	events: GalleryEvents,
	// the browser's styles come from the cascade; native reads the theme its provider shares
	reads: { locale: localeSource, theme: themeSource },
	slots: ["empty"],
})

export const GalleryLogic = GalleryDefinition.logic({
	init: () => ({ broken: [] }),
	update: ($, message) =>
		GalleryMessage.match(message, {
			ActivatedRecord: ({ item }) => ($.props.records.some((i) => i.id === item) ? $.emit(GalleryEvents.RequestedOpen({ item })) : $.model),
			ClickedCreate: () => ($.props.create === undefined ? $.model : $.emit(GalleryEvents.RequestedCreate({}))),
			FailedCover: ({ item }) => ($.model.broken.includes(item) ? $.model : $.evolve({ broken: (b) => [...b.slice(-199), item] })),
		}),
})
