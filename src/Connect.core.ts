import { Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { allows, Can } from "./domain/Permission.ts"
import type { Tone } from "./variants.ts"
import { localeSource } from "./locale/key.ts"
import { themeSource } from "./theme/key.ts"
import { connectLabels } from "./locale/en/connect.ts"

// What a connection is, on any host: an outside app or account, where it stands, and the one next
// step it offers (Connect, Reconnect, or Disconnect after a confirmation that says what stops); and a
// catalog of them filtered by a search and a category. Every step only asks: the app runs the sign-in
// or the revocation and sends the new status back. The browser's views are Connect.ts, the phone's
// native/Connect.ts.

const english = connectLabels
export type ConnectLabelKey = keyof typeof english

export const ConnectorStatus = /* @__PURE__ */ Schema.Literals([
	"available",
	"connecting",
	"connected",
	"syncing",
	"limited",
	"expired",
	"failed",
	"requested",
	"disconnecting",
	"disconnected",
	"unavailable",
])
export type ConnectorStatus = typeof ConnectorStatus.Type

export const statusWords: Record<ConnectorStatus, { readonly label: ConnectLabelKey; readonly tone: Tone } | null> = {
	available: null,
	connecting: { label: "connect.statusConnecting", tone: "info" },
	connected: { label: "connect.statusConnected", tone: "success" },
	syncing: { label: "connect.statusSyncing", tone: "info" },
	limited: { label: "connect.statusLimited", tone: "warning" },
	expired: { label: "connect.statusExpired", tone: "warning" },
	failed: { label: "connect.statusFailed", tone: "danger" },
	requested: { label: "connect.statusRequested", tone: "info" },
	disconnecting: { label: "connect.statusDisconnecting", tone: "neutral" },
	disconnected: { label: "connect.statusDisconnected", tone: "neutral" },
	unavailable: { label: "connect.statusUnavailable", tone: "neutral" },
}

export const isConnected = (status: ConnectorStatus) => status === "connected" || status === "syncing" || status === "limited"
export const needsReconnect = (status: ConnectorStatus) => status === "expired" || status === "failed"
export const canStart = (status: ConnectorStatus) => status === "available" || status === "disconnected"

export const ConnectorStep = /* @__PURE__ */ Schema.Struct({
	label: Schema.String,
	/** a page to go to: the step becomes a link */
	href: Schema.optional(Schema.String),
})

export const ConnectorCardProps = /* @__PURE__ */ Schema.Struct({
	/** the connector's id, unique among its siblings */
	id: Schema.String,
	/** this card's id for agents, unique on the page; `connector:<id>` by default */
	agentId: Schema.optional(Schema.String),
	/** the service's name: "Shared drive" */
	name: Schema.String,
	/** what it lets an agent do, in a sentence */
	description: Schema.optional(Schema.String),
	/** an image URL for the app's icon; the name's first letter otherwise */
	icon: Schema.optional(Schema.String),
	/** where the connection stands: available, connected, syncing, expired, failed and so on */
	status: ConnectorStatus,
	/** replaces the status's default words */
	statusLabel: Schema.optional(Schema.String),
	/** a line under the status: "Last synced 2 minutes ago", "Expired Nov 3", "Waiting for the workspace admin" */
	detail: Schema.optional(Schema.String),
	/** the account it signs in as: "ana@example.com" */
	account: Schema.optional(Schema.String),
	/** whose connection it is, when shared: "Shared by Ben", "Your own account" */
	owner: Schema.optional(Schema.String),
	/** what relies on it: "Used by 4 workflows" */
	usedBy: Schema.optional(Schema.String),
	/** what it may do, plainly: ["Read issues", "Post messages"] */
	permissions: Schema.optional(Schema.Array(Schema.String)),
	/**
	 * what this person may do: "connect" connects or reconnects it (and changes where it applies),
	 * "disconnect" disconnects it. Left out, they may connect and not disconnect.
	 */
	can: Schema.optional(Can(["connect", "disconnect"])),
	/** why it can't be connected: "Turned off by your admin", "Data is still being removed" */
	lockedReason: Schema.optional(Schema.String),
	/** why it can't be disconnected: "Required by your team" */
	requiredReason: Schema.optional(Schema.String),
	/** what stops on disconnect: "Indexed pages are deleted. 4 workflows pause." */
	disconnectWarning: Schema.optional(Schema.String),
	/** the connect button's words; `Connect` by default */
	connectLabel: Schema.optional(Schema.String),
	/** a second step: "Manage", "Retry sync", "Cancel request" */
	secondary: Schema.optional(ConnectorStep),
	/** where it may be used, as checkboxes */
	appliesTo: Schema.optional(
		Schema.Struct({
			legend: Schema.String,
			options: Schema.Array(
				Schema.Struct({
					value: Schema.String,
					label: Schema.String,
					checked: Schema.Boolean,
					/** why this one can't change: "Set by your admin" */
					lockedReason: Schema.optional(Schema.String),
				}),
			),
		}),
	),
	/** a card in a grid, or a row in a list */
	layout: Schema.optional(Schema.Literals(["card", "row"])),
})
export type ConnectorCardProps = typeof ConnectorCardProps.Type

export const allowsConnect = (props: ConnectorCardProps) => props.can === undefined || allows(props.can, "connect")

export const ConnectorCardModel = /* @__PURE__ */ Schema.Struct({ confirming: Schema.Boolean })
export type ConnectorCardModel = typeof ConnectorCardModel.Type

export const ConnectorCardMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ClickedConnect: {},
	ClickedReconnect: {},
	ClickedDisconnect: {},
	ClickedKeep: {},
	ConfirmedDisconnect: {},
	ClickedSecondary: {},
	ToggledApplies: { value: Schema.String, checked: Schema.Boolean },
	CompletedFocus: {},
})

export const ConnectorCardEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** start connecting: the app runs the sign-in */
	RequestedConnect: {},
	/** sign in again to a connection that expired or failed */
	RequestedReconnect: {},
	/** disconnect, after the person confirmed */
	RequestedDisconnect: {},
	/** the second step was pressed: "Manage", "Retry sync" */
	RequestedSecondary: {},
	/** every value that should be checked now */
	RequestedApplies: { values: Schema.Array(Schema.String) },
})

export const mayConnect = (props: ConnectorCardProps) =>
	allowsConnect(props) && props.lockedReason === undefined && props.status !== "unavailable"
export const mayDisconnect = (props: ConnectorCardProps) =>
	allows(props.can, "disconnect") && props.requiredReason === undefined && isConnected(props.status)
export const mayApply = (props: ConnectorCardProps, value: string) => {
	const option = props.appliesTo?.options.find((o) => o.value === value)
	return option !== undefined && option.lockedReason === undefined && allowsConnect(props)
}
export const checkedValues = (props: ConnectorCardProps) =>
	(props.appliesTo?.options ?? []).flatMap((o) => (o.checked ? [o.value] : []))

/** The status in words, as a person and an agent read it. */
export const connectorStatusText = (props: Pick<ConnectorCardProps, "status" | "statusLabel">) =>
	props.statusLabel ?? (statusWords[props.status] === null ? undefined : english[statusWords[props.status]!.label]) ?? "Not connected"

const ConnectorCardDefinition = /* @__PURE__ */ Component.define({
	name: "ConnectorCard",
	props: ConnectorCardProps,
	model: ConnectorCardModel,
	message: ConnectorCardMessage,
	events: ConnectorCardEvents,
	reads: { locale: localeSource, theme: themeSource },
})

/** Each host moves its own focus after these: to Keep when the confirmation opens, back to Disconnect when it closes. */
export const ConnectorCardLogic = /* @__PURE__ */ ConnectorCardDefinition.logic({
	init: () => ({ confirming: false }),
	update: ($, message) =>
		ConnectorCardMessage.match(message, {
			ClickedConnect: () => (mayConnect($.props) && canStart($.props.status) ? $.emit(ConnectorCardEvents.RequestedConnect()) : $.model),
			ClickedReconnect: () => (mayConnect($.props) && needsReconnect($.props.status) ? $.emit(ConnectorCardEvents.RequestedReconnect()) : $.model),
			ClickedDisconnect: () => (mayDisconnect($.props) ? $.evolve({ confirming: true }) : $.model),
			ClickedKeep: () => $.evolve({ confirming: false }),
			ConfirmedDisconnect: () =>
				mayDisconnect($.props) ? $.evolve({ confirming: false }).emit(ConnectorCardEvents.RequestedDisconnect()) : $.evolve({ confirming: false }),
			ClickedSecondary: () =>
				$.props.secondary !== undefined && $.props.secondary.href === undefined ? $.emit(ConnectorCardEvents.RequestedSecondary()) : $.model,
			ToggledApplies: ({ value, checked }) => {
				if (!mayApply($.props, value)) return $.model
				const others = checkedValues($.props).filter((v) => v !== value)
				const order = ($.props.appliesTo?.options ?? []).map((o) => o.value)
				const values = (checked ? [...others, value] : others).toSorted((a, b) => order.indexOf(a) - order.indexOf(b))
				return $.emit(ConnectorCardEvents.RequestedApplies({ values }))
			},
			CompletedFocus: () => $.model,
		}),
})

export const CatalogConnector = /* @__PURE__ */ Schema.Struct({
	...ConnectorCardProps.fields,
	/** for the category filter: "Communication", "Developer tools" */
	category: Schema.optional(Schema.String),
})
export type CatalogConnector = typeof CatalogConnector.Type

export const ConnectorCatalogProps = /* @__PURE__ */ Schema.Struct({
	/** the id agents know this catalog by; `catalog:<label>` by default */
	agentId: Schema.optional(Schema.String),
	/** "Connectors", "Apps" */
	label: Schema.String,
	/** the services, each with its category and status */
	connectors: Schema.Array(CatalogConnector),
	/** cards in a grid (browsing) or rows in a list (what's connected) */
	layout: Schema.optional(Schema.Literals(["card", "row"])),
	/** show the search field and category filter; by default only for more than 6 connectors */
	searchable: Schema.optional(Schema.Boolean),
	/** the search field's placeholder; `Name or what it does` by default */
	searchPlaceholder: Schema.optional(Schema.String),
	/** what an empty catalog says; `Nothing to connect yet` by default */
	emptyTitle: Schema.optional(Schema.String),
	/** a hint under the empty title at what to do next */
	emptyHint: Schema.optional(Schema.String),
})
export type ConnectorCatalogProps = typeof ConnectorCatalogProps.Type

export const ConnectorCatalogModel = /* @__PURE__ */ Schema.Struct({ query: Schema.String, category: Schema.String })
export type ConnectorCatalogModel = typeof ConnectorCatalogModel.Type

export const ConnectorCatalogMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	UpdatedQuery: { query: Schema.String },
	PickedCategory: { category: Schema.String },
	ClearedFilters: {},
	ConnectorAsked: { id: Schema.String, event: Schema.Literals(["connect", "reconnect", "disconnect", "secondary"]) },
	ConnectorApplies: { id: Schema.String, values: Schema.Array(Schema.String) },
})

export const ConnectorCatalogEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** start connecting a service: the app runs the sign-in */
	RequestedConnect: { id: Schema.String },
	/** sign in again to a connection that expired or failed */
	RequestedReconnect: { id: Schema.String },
	/** disconnect a service, after the person confirmed */
	RequestedDisconnect: { id: Schema.String },
	/** a service's second step was pressed: "Manage", "Retry sync" */
	RequestedSecondary: { id: Schema.String },
	/** what a service applies to changed: every value that should be checked now */
	RequestedApplies: { id: Schema.String, values: Schema.Array(Schema.String) },
})

/** The category filter's value for every category. */
export const ALL = ""

/** The connectors a query and category leave, in the given order. Matches name, description and category. */
export const filterConnectors = <C extends CatalogConnector>(
	connectors: ReadonlyArray<C>,
	query: string,
	category: string,
): ReadonlyArray<C> => {
	const words = query.trim().toLocaleLowerCase().split(/\s+/u).filter((w) => w !== "")
	return connectors.filter((c) => {
		if (category !== ALL && c.category !== category) {
			return false
		}
		const text = [c.name, c.description, c.category].join(" ").toLocaleLowerCase()
		return words.every((w) => text.includes(w))
	})
}

export const categoriesOf = (connectors: ReadonlyArray<CatalogConnector>) => [
	...new Set(connectors.flatMap((c) => (c.category === undefined ? [] : [c.category]))),
]

const ConnectorCatalogDefinition = /* @__PURE__ */ Component.define({
	name: "ConnectorCatalog",
	props: ConnectorCatalogProps,
	model: ConnectorCatalogModel,
	message: ConnectorCatalogMessage,
	events: ConnectorCatalogEvents,
	reads: { locale: localeSource, theme: themeSource },
})

export const ConnectorCatalogLogic = /* @__PURE__ */ ConnectorCatalogDefinition.logic({
	init: () => ({ query: "", category: ALL }),
	update: ($, message) =>
		ConnectorCatalogMessage.match(message, {
			UpdatedQuery: ({ query }) => $.evolve({ query }),
			PickedCategory: ({ category }) => $.evolve({ category }),
			ClearedFilters: () => $.evolve({ query: "", category: ALL }),
			ConnectorAsked: ({ id, event }) =>
				event === "connect" ? $.emit(ConnectorCatalogEvents.RequestedConnect({ id }))
					: event === "reconnect" ? $.emit(ConnectorCatalogEvents.RequestedReconnect({ id }))
						: event === "disconnect" ? $.emit(ConnectorCatalogEvents.RequestedDisconnect({ id }))
							: $.emit(ConnectorCatalogEvents.RequestedSecondary({ id })),
			ConnectorApplies: ({ id, values }) => $.emit(ConnectorCatalogEvents.RequestedApplies({ id, values })),
		}),
})

/** Whether a catalog shows its search and category filter: when asked, or with more than 6 connectors. */
export const searchableOf = (props: ConnectorCatalogProps) => props.searchable ?? props.connectors.length > 6
