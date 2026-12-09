import { Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { ClientGrant, DEFAULT_LIFETIME, GrantLevel, GrantRequest, grantLifetimes, grantRequestOf, grantStands } from "./domain/ClientGrant.ts"
import { Outcome, pendingOf } from "./domain/Outcome.ts"
import { localeSource } from "./locale/key.ts"
import { themeSource } from "./theme/key.ts"

// Grants for outside AI clients, on any host: make one (who it's for, what it may do, where it
// reaches, how long), see its token once with setup to paste, and revoke the ones that stand after a
// confirmation. The app keeps the grants and makes the token; this piece only asks. The browser's view
// is ClientGrants.ts, the phone's native/ClientGrants.ts.

export { ClientGrant, GrantRequest, grantLifetimes }

export const ClientGrantsProps = /* @__PURE__ */ Schema.Struct({
	/** the grants the person made, newest first; ended ones read as ended */
	grants: Schema.Array(ClientGrant),
	/** ISO time, for what's left of each grant */
	now: Schema.String,
	/** the app's name in a client's config: "Workflows" */
	appName: Schema.String,
	/** where clients reach the app: "https://example.com/mcp" */
	url: Schema.String,
	/** the token of the grant just made, until the person says Done; never kept elsewhere */
	made: Schema.optional(Schema.NullOr(Schema.Struct({ client: Schema.String, token: Schema.Redacted(Schema.String) }))),
	/** the app's answer to the last ask: "make", or a grant's id for its revoke */
	outcome: Schema.optional(Schema.NullOr(Outcome)),
	/** what the places a grant can be limited to are called here, under the field */
	reachHint: Schema.optional(Schema.String),
	locale: Schema.optional(Schema.String),
})
export type ClientGrantsProps = typeof ClientGrantsProps.Type

export const ClientGrantsModel = /* @__PURE__ */ Schema.Struct({
	client: Schema.String,
	level: GrantLevel,
	reach: Schema.String,
	lifetime: Schema.Number,
	/** the field a Make found wrong */
	problem: Schema.NullOr(Schema.Literals(["client", "level", "lifetime"])),
	/** the grant whose revoke asks to confirm */
	confirming: Schema.NullOr(Schema.String),
})
export type ClientGrantsModel = typeof ClientGrantsModel.Type

export const ClientGrantsMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	TypedClient: { text: Schema.String },
	PickedLevel: { level: GrantLevel },
	TypedReach: { text: Schema.String },
	PickedLifetime: { lifetime: Schema.Number },
	ClickedMake: {},
	ClickedRevoke: { id: Schema.String },
	ClickedKeep: {},
	ConfirmedRevoke: { id: Schema.String },
	ClickedDone: {},
})

export const ClientGrantsEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** make this grant; pass its token back as `made` */
	RequestedGrant: { request: GrantRequest },
	/** revoke a grant, after the person confirmed: its token stops working */
	RequestedRevoke: { id: Schema.String },
	/** the person copied the token: drop `made` */
	RequestedDismiss: {},
})

export const emptyGrantForm = { client: "", level: 1, reach: "", lifetime: DEFAULT_LIFETIME } as const

/** Each level's name and what it allows, as label keys. */
export const levelWords = [
	{ level: 1, label: "clientGrants.levelRead", hint: "clientGrants.levelReadHint" },
	{ level: 2, label: "clientGrants.levelWrite", hint: "clientGrants.levelWriteHint" },
	{ level: 3, label: "clientGrants.levelAll", hint: "clientGrants.levelAllHint" },
] as const

const DAY = 86_400_000

/** A lifetime's words, as a label key and its count. */
export const lifetimeWords = (ms: number) =>
	ms < DAY ? { key: "clientGrants.oneHour", n: 1 } as const
		: ms === DAY ? { key: "clientGrants.oneDay", n: 1 } as const
		: ms >= 365 * DAY ? { key: "clientGrants.oneYear", n: 1 } as const
		: { key: "clientGrants.nDays", n: Math.round(ms / DAY) } as const

/** The grants still standing, then the ended ones. */
export const grantsInOrder = (props: ClientGrantsProps) => [
	...props.grants.filter((g) => grantStands(g, props.now)),
	...props.grants.filter((g) => !grantStands(g, props.now)),
]

/** The ask the app is still answering, if any. */
export const busyWith = (props: ClientGrantsProps) => pendingOf(props.outcome)

const ClientGrantsDefinition = /* @__PURE__ */ Component.define({
	name: "ClientGrants",
	props: ClientGrantsProps,
	model: ClientGrantsModel,
	message: ClientGrantsMessage,
	events: ClientGrantsEvents,
	reads: { locale: localeSource, theme: themeSource },
})

export const ClientGrantsLogic = /* @__PURE__ */ ClientGrantsDefinition.logic({
	init: () => ({ ...emptyGrantForm, problem: null, confirming: null }),
	update: ($, message) =>
		ClientGrantsMessage.match(message, {
			TypedClient: ({ text }) => $.evolve({ client: text, problem: $.model.problem === "client" ? null : $.model.problem }),
			PickedLevel: ({ level }) => $.evolve({ level }),
			TypedReach: ({ text }) => $.evolve({ reach: text }),
			PickedLifetime: ({ lifetime }) => $.evolve({ lifetime }),
			ClickedMake: () => {
				if (busyWith($.props) !== null || $.props.made != null) return $.model
				const asked = grantRequestOf($.model)
				return asked._tag === "Problem" ? $.evolve({ problem: asked.field }) : $.evolve({ problem: null }).emit(ClientGrantsEvents.RequestedGrant({ request: asked.request }))
			},
			ClickedRevoke: ({ id }) => ($.props.grants.some((g) => g.id === id) ? $.evolve({ confirming: id }) : $.model),
			ClickedKeep: () => $.evolve({ confirming: null }),
			ConfirmedRevoke: ({ id }) =>
				$.model.confirming !== id || busyWith($.props) !== null ? $.model : $.evolve({ confirming: null }).emit(ClientGrantsEvents.RequestedRevoke({ id })),
			// the form starts over once its token is put away
			ClickedDone: () => ($.props.made == null ? $.model : $.evolve({ ...emptyGrantForm, problem: null }).emit(ClientGrantsEvents.RequestedDismiss())),
		}),
})
