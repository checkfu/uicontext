import { Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { Can } from "./domain/Permission.ts"
import { DatabaseLayout, DatabaseView } from "./domain/Database.ts"
import { directionSource, inlineKey, readingDirection } from "./direction/key.ts"
import { localeSource } from "./locale/key.ts"
import { themeSource } from "./theme/key.ts"

// What an inline database is, on any host: its props, events and the rules for renaming it and
// moving between its views. The browser's view is InlineDatabase.ts, the phone's
// native/InlineDatabase.ts.

export { DatabaseLayout, DatabaseView }

export const InlineDatabaseProps = /* @__PURE__ */ Schema.Struct({
	/** the database block's id in the document (or any id unique on the page outside an editor) */
	block: Schema.String,
	/** the collection's name */
	title: Schema.String,
	/** the saved views the switcher offers: an id, a name and a layout each */
	views: Schema.Array(DatabaseView),
	/** the view shown now, by id */
	view: Schema.String,
	/** how many records the view shows */
	count: Schema.optional(Schema.Number),
	/** "edit" renames the collection, "create" adds records; both by default */
	can: Schema.optional(Can(["edit", "create"])),
	/** the add button's words: "New task" */
	create: Schema.optional(Schema.String),
	/**
	 * more ways to add a record, in a menu beside New: a row template, "Generate with AI…". Picking
	 * one emits `RequestedCreateFrom`.
	 */
	createOptions: Schema.optional(Schema.Array(Schema.Struct({ id: Schema.String, label: Schema.String, description: Schema.optional(Schema.String) }))),
	/** the records are on their way: the view says so instead of looking empty */
	loading: Schema.optional(Schema.Boolean),
	/** offers Open, to show the collection as a page of its own; true by default. Off on that page */
	openable: Schema.optional(Schema.Boolean),
	/**
	 * a linked view: the records are another database's, named here ("Launch tasks"), shown through
	 * this block's own views. An arrow by the title says so.
	 */
	linked: Schema.optional(Schema.String),
	/** what to say when `count` is 0, in place of the view: "No tasks in this view yet" */
	empty: Schema.optional(Schema.String),
})
export type InlineDatabaseProps = typeof InlineDatabaseProps.Type

export const InlineDatabaseModel = /* @__PURE__ */ Schema.Struct({ renaming: Schema.Boolean, draft: Schema.String })
export type InlineDatabaseModel = typeof InlineDatabaseModel.Type

export const InlineDatabaseMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ClickedTitle: {},
	UpdatedTitleDraft: { value: Schema.String },
	PressedTitleKey: { key: Schema.String },
	BlurredTitle: {},
	ClickedView: { view: Schema.String },
	PickedViewMenu: { view: Schema.String },
	PressedViewKey: { view: Schema.String, key: Schema.String },
	ClickedOpen: {},
	ClickedCreate: {},
	PickedCreateOption: { option: Schema.String },
})

export const InlineDatabaseEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** show another saved view */
	RequestedView: { block: Schema.String, view: Schema.String },
	/** the person renamed the collection */
	RequestedTitle: { block: Schema.String, title: Schema.String },
	/** open the collection as a page of its own */
	RequestedOpen: { block: Schema.String },
	/** add a new record to the collection */
	RequestedCreate: { block: Schema.String },
	/** add a record one of `createOptions`' ways */
	RequestedCreateFrom: { block: Schema.String, option: Schema.String },
})

/** Leaving `can` out allows both. */
export const may = (props: InlineDatabaseProps, action: "edit" | "create") => props.can === undefined || props.can.includes(action)

/** The view an arrow key moves to from `view`, or undefined when it stays: the views are one tab stop. */
export const viewAfterKey = (views: ReadonlyArray<DatabaseView>, view: string, key: string): DatabaseView | undefined => {
	const at = views.findIndex((v) => v.id === view)
	const next =
		key === "ArrowRight" ? views[(at + 1) % views.length] : key === "ArrowLeft" ? views[(at - 1 + views.length) % views.length] : key === "Home" ? views[0] : key === "End" ? views.at(-1) : undefined
	return next === undefined || next.id === view ? undefined : next
}

const InlineDatabaseDefinition = /* @__PURE__ */ Component.define({
	name: "InlineDatabase",
	props: InlineDatabaseProps,
	model: InlineDatabaseModel,
	message: InlineDatabaseMessage,
	events: InlineDatabaseEvents,
	// arrow keys follow the reading direction; native reads the theme its provider shares
	reads: { locale: localeSource, direction: directionSource, theme: themeSource },
	slots: ["view"],
})

export const InlineDatabaseLogic = /* @__PURE__ */ InlineDatabaseDefinition.logic({
	init: () => ({ renaming: false, draft: "" }),
	update: ($, message) => {
		const finish = () => {
			const title = $.model.draft.trim()
			const step = $.evolve({ renaming: false })
			return title === "" || title === $.props.title ? step : step.emit(InlineDatabaseEvents.RequestedTitle({ block: $.props.block, title }))
		}
		const show = (view: string) =>
			view === $.props.view || !$.props.views.some((v) => v.id === view) ? $.model : $.emit(InlineDatabaseEvents.RequestedView({ block: $.props.block, view }))
		return InlineDatabaseMessage.match(message, {
			ClickedTitle: () => (may($.props, "edit") ? $.evolve({ renaming: true, draft: $.props.title }) : $.model),
			UpdatedTitleDraft: ({ value }) => $.evolve({ draft: value }),
			PressedTitleKey: ({ key }) => (key === "Escape" ? $.evolve({ renaming: false }) : key === "Enter" ? finish() : $.model),
			BlurredTitle: () => ($.model.renaming ? finish() : $.model),
			ClickedView: ({ view }) => show(view),
			PickedViewMenu: ({ view }) => show(view),
			PressedViewKey: ({ view, key }) => {
				const next = viewAfterKey($.props.views, view, inlineKey(key, readingDirection($.reads)))
				return next === undefined ? $.model : $.emit(InlineDatabaseEvents.RequestedView({ block: $.props.block, view: next.id }))
			},
			ClickedOpen: () => $.props.openable === false ? $.model : $.emit(InlineDatabaseEvents.RequestedOpen({ block: $.props.block })),
			ClickedCreate: () => (may($.props, "create") ? $.emit(InlineDatabaseEvents.RequestedCreate({ block: $.props.block })) : $.model),
			PickedCreateOption: ({ option }) =>
				may($.props, "create") && ($.props.createOptions ?? []).some((o) => o.id === option) ? $.emit(InlineDatabaseEvents.RequestedCreateFrom({ block: $.props.block, option })) : $.model,
		})
	},
})
