import { Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { Actor } from "./domain/Actor.ts"
import { formatCount } from "./domain/Format.ts"
import { localeSource } from "./locale/key.ts"
import { themeSource } from "./theme/key.ts"

// What the activity inbox is, on any host: its items and filters, and what a press asks the app for.
// The browser's view is ActivityInbox.ts, the phone's native/ActivityInbox.ts.

export const ActivityKind = /* @__PURE__ */ Schema.Literals(["mention", "thread", "reaction", "app"])
export type ActivityKind = typeof ActivityKind.Type

export const ActivityFilter = /* @__PURE__ */ Schema.Literals(["all", "mentions", "threads", "reactions"])
export type ActivityFilter = typeof ActivityFilter.Type

export const ActivityItem = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	kind: ActivityKind,
	actor: Actor,
	/** where it happened: "#design-crit", "Ben Okafor" */
	context: Schema.String,
	/** the message, or for a reaction the message reacted to */
	snippet: Schema.String,
	/** a reaction's emoji, or several with spaces between: "👀 💯" (the badge shows the first) */
	emoji: Schema.optional(Schema.String),
	/** others who did the same: "and 2 others" */
	others: Schema.optional(Schema.Number),
	/** for a mention: the reader's keyword it said, when it didn't name them */
	keyword: Schema.optional(Schema.String),
	at: Schema.String,
	unread: Schema.Boolean,
	/** a printed route to the message */
	href: Schema.String,
})
export type ActivityItem = typeof ActivityItem.Type

export const ActivityInboxProps = /* @__PURE__ */ Schema.Struct({
	items: Schema.Array(ActivityItem),
	filter: ActivityFilter,
	/** the time now, ISO: "5 minutes ago" */
	now: Schema.String,
	agentId: Schema.optional(Schema.String),
})
export type ActivityInboxProps = typeof ActivityInboxProps.Type

export const ActivityInboxMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ClickedFilter: { filter: ActivityFilter },
	ClickedMarkRead: { id: Schema.String },
	ClickedItem: { id: Schema.String },
	ClickedMarkAllRead: {},
})

export const ActivityInboxEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	RequestedFilter: { filter: ActivityFilter },
	/** mark one item read: its Mark read button, or opening it */
	RequestedMarkRead: { id: Schema.String },
	/** mark every item the filter shows read */
	RequestedMarkAllRead: { ids: Schema.Array(Schema.String) },
	/** a phone opens the message at `href`; the browser's row is a link, which follows it itself */
	RequestedOpen: { id: Schema.String, href: Schema.String },
})
export type ActivityInboxEvents = typeof ActivityInboxEvents.Type

export const kindsOf: Record<ActivityFilter, ReadonlyArray<ActivityKind>> = {
	all: ["mention", "thread", "reaction", "app"],
	mentions: ["mention"],
	threads: ["thread"],
	reactions: ["reaction"],
}
export const filterLabels: Record<ActivityFilter, string> = { all: "All", mentions: "Mentions", threads: "Threads", reactions: "Reactions" }

/** The items a filter shows, newest first. */
export const activityShown = (items: ReadonlyArray<ActivityItem>, filter: ActivityFilter) =>
	[...items.filter((i) => kindsOf[filter].includes(i.kind))].sort((a, b) => Date.parse(b.at) - Date.parse(a.at))

/** What happened, as one sentence: "Ada mentioned you in #design-crit". */
export const verb = (item: ActivityItem) => {
	const who = item.others !== undefined && item.others > 0 ? `${item.actor.name} and ${formatCount(item.others, "other")}` : item.actor.name
	switch (item.kind) {
		case "mention":
			return item.keyword === undefined ? `${who} mentioned you in ${item.context}` : `${who} said “${item.keyword}” in ${item.context}`
		case "thread":
			return `${who} replied in a thread in ${item.context}`
		case "reaction":
			return `${who} reacted ${item.emoji ?? ""} to your message in ${item.context}`
		case "app":
			return `${who} in ${item.context}`
	}
}

const ActivityInboxDefinition = /* @__PURE__ */ Component.define({
	name: "ActivityInbox",
	props: ActivityInboxProps,
	model: Schema.Null,
	message: ActivityInboxMessage,
	events: ActivityInboxEvents,
	reads: { locale: localeSource, theme: themeSource },
})

/** The activity inbox with no view: hosts finish it with `Html.component(ActivityInboxLogic)` or `Native.component(ActivityInboxLogic)`. */
export const ActivityInboxLogic = ActivityInboxDefinition.logic({
	init: () => null,
	update: ($, message) =>
		ActivityInboxMessage.match(message, {
			ClickedFilter: ({ filter }) => (filter === $.props.filter ? $.model : $.emit(ActivityInboxEvents.RequestedFilter({ filter }))),
			ClickedMarkRead: ({ id }) => ($.props.items.some((i) => i.id === id && i.unread) ? $.emit(ActivityInboxEvents.RequestedMarkRead({ id })) : $.model),
			ClickedItem: ({ id }) => {
				const item = $.props.items.find((i) => i.id === id)
				if (item === undefined) return $.model
				return item.unread
					? $.emit(ActivityInboxEvents.RequestedMarkRead({ id }), ActivityInboxEvents.RequestedOpen({ id, href: item.href }))
					: $.emit(ActivityInboxEvents.RequestedOpen({ id, href: item.href }))
			},
			ClickedMarkAllRead: () => {
				const ids = activityShown($.props.items, $.props.filter).filter((i) => i.unread).map((i) => i.id)
				return ids.length === 0 ? $.model : $.emit(ActivityInboxEvents.RequestedMarkAllRead({ ids }))
			},
		}),
})
