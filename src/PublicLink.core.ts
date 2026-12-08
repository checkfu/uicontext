import { Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { Can } from "./domain/Permission.ts"
import { localeSource } from "./locale/key.ts"
import { themeSource } from "./theme/key.ts"

// A public link's core: one thing anyone can read by its address, with no sign-in. Make a link, copy
// it, or turn it off after a confirmation (a new link is a new address). It runs on any host: the
// browser draws it in ./PublicLink.ts, a phone in ./native/PublicLink.ts. The app makes and revokes
// the link; every change is an event, and the link comes back through props. A link on the open web
// can also say whether search engines may list it (`indexing`), and why a thing that has no link of
// its own is public already (`via`: a page above it is).

export const PublicLinkProps = /* @__PURE__ */ Schema.Struct({
	/** identifies the shared thing in the events */
	id: Schema.String,
	/** the address while the link is on; null while only the owner can see it */
	url: Schema.NullOr(Schema.String),
	/** the heading; "Share by link" by default */
	title: Schema.optional(Schema.String),
	/** what a reader gets, while the link is on; "Anyone with the link can read it. Nothing else." by default */
	scope: Schema.optional(Schema.String),
	/** "share" when this person may make or turn off the link */
	can: Can(["share"]),
	/** whether search engines may list it, for a link on the open web; left out hides the choice */
	indexing: Schema.optional(Schema.Boolean),
	/** while off, the thing above it that already puts it on the web: "Handbook" */
	via: Schema.optional(Schema.NullOr(Schema.String)),
	/** the request on its way */
	pending: Schema.optional(Schema.NullOr(Schema.Literals(["make", "stop", "indexing"]))),
	/** why the last request was refused, as a sentence */
	refusal: Schema.optional(Schema.NullOr(Schema.String)),
})
export type PublicLinkProps = typeof PublicLinkProps.Type

export const PublicLinkMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	PressedMake: {},
	PressedStop: {},
	ConfirmedStop: {},
	CancelledStop: {},
	ToggledIndexing: { indexing: Schema.Boolean },
})

export const PublicLinkEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** make a link: send its address back as `url` */
	RequestedLink: { id: Schema.String },
	/** turn the link off for good: send `url: null` back */
	RequestedStop: { id: Schema.String },
	/** let search engines list it, or ask them to leave it out: send `indexing` back */
	RequestedIndexing: { id: Schema.String, indexing: Schema.Boolean },
})

/** Whether the person may change the link now: allowed, and nothing on its way. */
export const changeable = (props: PublicLinkProps) => props.can.includes("share") && (props.pending ?? null) === null

const PublicLinkDefinition = /* @__PURE__ */ Component.define({
	name: "PublicLink",
	props: PublicLinkProps,
	model: Schema.Struct({ confirming: Schema.Boolean }),
	message: PublicLinkMessage,
	events: PublicLinkEvents,
	reads: { locale: localeSource, theme: themeSource },
	restore: false,
})

/** The link with no view: hosts finish it with `Html.component(PublicLinkLogic)` or `Native.component(PublicLinkLogic)`. */
export const PublicLinkLogic = /* @__PURE__ */ PublicLinkDefinition.logic({
	init: () => ({ confirming: false }),
	update: ($, message) =>
		PublicLinkMessage.match(message, {
			PressedMake: () => (changeable($.props) && $.props.url === null ? $.emit(PublicLinkEvents.RequestedLink({ id: $.props.id })) : $.model),
			PressedStop: () => (changeable($.props) && $.props.url !== null ? $.evolve({ confirming: true }) : $.model),
			ConfirmedStop: () =>
				$.model.confirming && changeable($.props) && $.props.url !== null
					? $.evolve({ confirming: false }).emit(PublicLinkEvents.RequestedStop({ id: $.props.id }))
					: $.evolve({ confirming: false }),
			CancelledStop: () => $.evolve({ confirming: false }),
			ToggledIndexing: ({ indexing }) =>
				changeable($.props) && $.props.url !== null && $.props.indexing !== undefined && $.props.indexing !== indexing
					? $.emit(PublicLinkEvents.RequestedIndexing({ id: $.props.id, indexing }))
					: $.model,
		}),
})
