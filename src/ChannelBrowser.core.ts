import { Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { Outcome, outcomeFor } from "./domain/Outcome.ts"
import { Can } from "./domain/Permission.ts"
import { localeSource } from "./locale/key.ts"
import { themeSource } from "./theme/key.ts"

// Every channel the reader may see, to find one and join it: search by name or topic, show only the
// ones they're in or the ones they aren't, and sort by name or size. Join and Leave are requests the
// app answers through `outcome`; while one travels the row shows its new state, and a refusal puts
// it back with the reason. Opening a channel, or asking for a new one, is the app's to do. It runs
// on any host: the browser draws a list with a search field (./ChannelBrowser.ts), native the same
// as rows (./native/ChannelBrowser.ts).

export const BrowsedChannel = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** without "#" */
	name: Schema.String,
	topic: Schema.optional(Schema.String),
	/** only invited people see it: a lock instead of "#" */
	private: Schema.optional(Schema.Boolean),
	members: Schema.Number,
	/** the reader is in it */
	joined: Schema.Boolean,
	/** why the reader can't leave it: "Everyone is in #general" */
	stays: Schema.optional(Schema.String),
	/** kept for its history; nobody joins or posts. Listed only under the Archived filter */
	archived: Schema.optional(Schema.Boolean),
})
export type BrowsedChannel = typeof BrowsedChannel.Type

export const ChannelFilter = /* @__PURE__ */ Schema.Literals(["all", "joined", "other", "archived"])
export type ChannelFilter = typeof ChannelFilter.Type

export const ChannelSort = /* @__PURE__ */ Schema.Literals(["name", "members"])
export type ChannelSort = typeof ChannelSort.Type

export const ChannelBrowserProps = /* @__PURE__ */ Schema.Struct({
	/** names it for agents and keys its request ids: "browse-channels" */
	id: Schema.String,
	channels: Schema.Array(BrowsedChannel),
	/** join a channel, leave one, ask for a new one */
	can: Can(["join", "leave", "create"]),
	/** the app's answer to the last join or leave, by its `request` */
	outcome: Schema.optional(Schema.NullOr(Outcome)),
})
export type ChannelBrowserProps = typeof ChannelBrowserProps.Type

const Sent = /* @__PURE__ */ Schema.Struct({ request: Schema.String, channel: Schema.String, join: Schema.Boolean })

export const ChannelBrowserModel = /* @__PURE__ */ Schema.Struct({
	query: Schema.String,
	filter: ChannelFilter,
	sort: ChannelSort,
	seq: Schema.Number,
	/** the last join or leave, held while it travels */
	sent: Schema.NullOr(Sent),
})
export type ChannelBrowserModel = typeof ChannelBrowserModel.Type

export const ChannelBrowserMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	UpdatedQuery: { query: Schema.String },
	PickedFilter: { filter: ChannelFilter },
	PickedSort: { sort: ChannelSort },
	ClickedJoin: { channel: Schema.String },
	ClickedLeave: { channel: Schema.String },
	ClickedOpen: { channel: Schema.String },
	ClickedCreate: {},
})
export type ChannelBrowserMessage = typeof ChannelBrowserMessage.Type

export const ChannelBrowserEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	RequestedJoin: { request: Schema.String, channel: Schema.String },
	RequestedLeave: { request: Schema.String, channel: Schema.String },
	RequestedOpen: { channel: Schema.String },
	/** ask for a new channel; `name` is what the reader searched for, to start the form with */
	RequestedCreate: { name: Schema.String },
})
export type ChannelBrowserEvents = typeof ChannelBrowserEvents.Type

const answerTo = (props: ChannelBrowserProps, model: ChannelBrowserModel) =>
	model.sent === null ? undefined : outcomeFor(props.outcome == null ? [] : [props.outcome], model.sent.request)

/** The join or leave the app hasn't answered yet. */
export const inFlight = (props: ChannelBrowserProps, model: ChannelBrowserModel) => {
	const outcome = answerTo(props, model)
	return model.sent !== null && (outcome === undefined || outcome._tag === "Pending") ? model.sent : null
}

/** Why the last join or leave was refused, and which channel it was for. */
export const refusal = (props: ChannelBrowserProps, model: ChannelBrowserModel) => {
	const outcome = answerTo(props, model)
	return outcome?._tag === "Refused" && model.sent !== null ? { channel: model.sent.channel, reason: outcome.reason } : null
}

const fold = (text: string) => text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase()

/**
 * The channels to list: a join or leave on its way already shows its new state (marked pending),
 * then the filter, the search (name first, then topic), and the sort.
 */
export const shownChannels = (props: ChannelBrowserProps, model: ChannelBrowserModel): ReadonlyArray<BrowsedChannel & { readonly pending?: boolean }> => {
	const sent = inFlight(props, model)
	const channels = props.channels.map((c) => (sent !== null && sent.channel === c.id ? { ...c, joined: sent.join, pending: true } : c))
	const needle = fold(model.query.trim().replace(/^#/u, ""))
	const inFilter = channels.filter((c) => (model.filter === "archived") === (c.archived === true) && (model.filter === "all" || model.filter === "archived" || (model.filter === "joined") === c.joined))
	const scored = inFilter.flatMap((c) => {
		if (needle === "") return [{ c, rank: 0 }]
		const name = fold(c.name)
		const rank = name.startsWith(needle) ? 0 : name.includes(needle) ? 1 : fold(c.topic ?? "").includes(needle) ? 2 : -1
		return rank === -1 ? [] : [{ c, rank }]
	})
	return scored
		.sort((a, b) => a.rank - b.rank || (model.sort === "members" ? b.c.members - a.c.members : 0) || a.c.name.localeCompare(b.c.name))
		.map(({ c }) => c)
}

const ChannelBrowserDefinition = /* @__PURE__ */ Component.define({
	name: "ChannelBrowser",
	props: ChannelBrowserProps,
	model: ChannelBrowserModel,
	message: ChannelBrowserMessage,
	events: ChannelBrowserEvents,
	reads: { locale: localeSource, theme: themeSource },
})

/** The channel browser with no view: hosts finish it with `Html.component(...)` or `Native.component(...)`. */
export const ChannelBrowserLogic = ChannelBrowserDefinition.logic({
	init: () => ({ query: "", filter: "all" as const, sort: "name" as const, seq: 0, sent: null }),
	update: ($, message) => {
		const { props, model } = $
		const busy = inFlight(props, model) !== null
		const send = (channel: string, join: boolean) => {
			const found = props.channels.find((c) => c.id === channel)
			if (busy || found === undefined || found.joined === join || !props.can.includes(join ? "join" : "leave")) return $.model
			if ((!join && found.stays !== undefined) || found.archived === true) return $.model
			const request = `${props.id}:${join ? "join" : "leave"}:${model.seq + 1}`
			return $.evolve({ seq: model.seq + 1, sent: { request, channel, join } })
				.emit(join ? ChannelBrowserEvents.RequestedJoin({ request, channel }) : ChannelBrowserEvents.RequestedLeave({ request, channel }))
		}
		return ChannelBrowserMessage.match(message, {
			UpdatedQuery: ({ query }) => $.evolve({ query }),
			PickedFilter: ({ filter }) => $.evolve({ filter }),
			PickedSort: ({ sort }) => $.evolve({ sort }),
			ClickedJoin: ({ channel }) => send(channel, true),
			ClickedLeave: ({ channel }) => send(channel, false),
			ClickedOpen: ({ channel }) => $.emit(ChannelBrowserEvents.RequestedOpen({ channel })),
			ClickedCreate: () => (props.can.includes("create") ? $.emit(ChannelBrowserEvents.RequestedCreate({ name: model.query.trim().replace(/^#/u, "") })) : $.model),
		})
	},
})
