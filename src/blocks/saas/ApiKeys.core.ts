import { Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { Outcome } from "../../domain/Outcome.ts"
import { ApiAccess, ApiKey } from "../../domain/Saas.ts"
import { localeSource } from "../../locale/key.ts"
import { themeSource } from "../../theme/key.ts"

export { ApiAccess, ApiKey } from "../../domain/Saas.ts"

// API keys on either host: every key by name, with the start of the key to recognize it, what it may
// do, and when it was last used. Creating one asks for a name (and, unless the app leaves them out,
// access and an expiry), then shows the whole key once: it's never shown again. Revoking asks first
// and names the key, since anything using it stops at once. The app makes and revokes keys; the
// piece never holds a key it didn't show. The browser draws it as a settings card with dialogs
// (./ApiKeys.ts), a phone as rows with a sheet (../../native/ApiKeys.ts).

/** What a create form asks besides the name. */
export const ApiKeyAsk = /* @__PURE__ */ Schema.Literals(["access", "expires"])
export type ApiKeyAsk = typeof ApiKeyAsk.Type

/** The words an app may change: personal tokens for AI tools read differently from server keys. */
export const ApiKeysCopy = /* @__PURE__ */ Schema.Struct({
	title: Schema.optional(Schema.String),
	lead: Schema.optional(Schema.String),
	/** the list's heading: "Keys" */
	section: Schema.optional(Schema.String),
	/** under the list's heading: how to send a key */
	description: Schema.optional(Schema.String),
	/** the button that makes one: "Create key" */
	create: Schema.optional(Schema.String),
	/** what one is called in a sentence: "key", "token" */
	noun: Schema.optional(Schema.String),
	empty: Schema.optional(Schema.String),
	emptyHint: Schema.optional(Schema.String),
	/** the name field's example: "Nightly export" */
	namePlaceholder: Schema.optional(Schema.String),
})
export type ApiKeysCopy = typeof ApiKeysCopy.Type

export const ApiKeysProps = /* @__PURE__ */ Schema.Struct({
	/** 2 when the block is part of a page with its own `h1`, such as one Settings page holding several */
	headingLevel: Schema.optional(Schema.Literals([1, 2])),
	keys: Schema.Array(ApiKey),
	/** the key the app just made, shown once */
	created: Schema.optional(Schema.NullOr(Schema.Struct({ name: Schema.String, value: Schema.Redacted(Schema.String) }))),
	/** the app's answer: request `create` or `revoke:<id>` */
	outcome: Schema.optional(Schema.NullOr(Outcome)),
	/** what the create form asks besides the name; both by default. Without access, the list shows none. */
	asks: Schema.optional(Schema.Array(ApiKeyAsk)),
	/** how to use a key, shown as code above the list: an address and the header to send */
	usage: Schema.optional(Schema.String),
	copy: Schema.optional(ApiKeysCopy),
})
export type ApiKeysProps = typeof ApiKeysProps.Type

export const ApiKeysModel = /* @__PURE__ */ Schema.Struct({
	creating: Schema.Boolean,
	name: Schema.String,
	access: ApiAccess,
	expires: Schema.String,
	tried: Schema.Boolean,
	revoking: Schema.NullOr(Schema.String),
})
export type ApiKeysModel = typeof ApiKeysModel.Type

export const ApiKeysMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ClickedCreate: {},
	ClosedCreate: {},
	UpdatedName: { name: Schema.String },
	PickedAccess: { access: Schema.String },
	PickedExpiry: { expires: Schema.String },
	SubmittedCreate: {},
	ClickedRevoke: { id: Schema.String },
	ClosedRevoke: {},
	ConfirmedRevoke: {},
	ClickedDoneShownOnce: {},
})

export const ApiKeysEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** `access` and `expires` are the defaults when the form doesn't ask them */
	RequestedCreate: { name: Schema.String, access: ApiAccess, expires: Schema.String },
	RequestedRevoke: { id: Schema.String },
	/** the person copied the new key and closed it: forget it */
	RequestedForgetCreated: {},
})

export const accessOptions = [
	{ value: "read", label: "Read only", description: "See projects, tasks and files." },
	{ value: "write", label: "Read and write", description: "Also create and change them." },
	{ value: "admin", label: "Full access", description: "Also manage members and settings." },
] as const
export const accessLabel: Record<ApiAccess, string> = { read: "Read only", write: "Read and write", admin: "Full access" }
export const expiryOptions = [
	{ value: "30", label: "30 days" },
	{ value: "90", label: "90 days" },
	{ value: "365", label: "1 year" },
	{ value: "never", label: "Never" },
] as const

/** The piece's words, the app's where it gave them. */
export const apiKeysCopy = (copy: ApiKeysCopy | undefined) => {
	const noun = copy?.noun ?? "key"
	return {
		title: copy?.title ?? "API keys",
		lead: copy?.lead ?? "Keys let scripts and other services use this workspace as you.",
		section: copy?.section ?? "Keys",
		description: copy?.description ?? "Send a key in the Authorization header. Keep keys out of code you share.",
		create: copy?.create ?? `Create ${noun}`,
		noun,
		empty: copy?.empty ?? "No API keys",
		emptyHint: copy?.emptyHint ?? `Create one for each script or service, so you can revoke one without breaking the others.`,
		namePlaceholder: copy?.namePlaceholder ?? "Nightly export",
		/** what the shown-once field is called: "API key", "Token" */
		secret: noun === "key" ? "API key" : `${noun.charAt(0).toUpperCase()}${noun.slice(1)}`,
		createTitle: noun === "key" ? "Create an API key" : `Create a ${noun}`,
	}
}

/** Whether the create form asks `ask`. */
export const asks = (props: Pick<ApiKeysProps, "asks">, ask: ApiKeyAsk) => (props.asks ?? ["access", "expires"]).includes(ask)

/** What's wrong with the name once the person tried to create, or undefined. */
export const nameProblem = (model: Pick<ApiKeysModel, "tried" | "name">, noun: string) =>
	model.tried ? requiredProblem(model.name, `Name the ${noun}, so you know what uses it.`) : undefined

/** A request is in flight. */
export const isPending = (outcome: Outcome | null | undefined, request: string) => outcome?._tag === "Pending" && outcome.request === request

const requiredProblem = (value: string, sentence: string) => (value.trim() === "" ? sentence : undefined)

const fresh = { name: "", access: "read", expires: "90", tried: false } as const

const ApiKeysDefinition = /* @__PURE__ */ Component.define({
	name: "ApiKeys",
	props: ApiKeysProps,
	model: ApiKeysModel,
	message: ApiKeysMessage,
	events: ApiKeysEvents,
	// the browser's styles come from the cascade; native reads the theme its provider shares
	reads: { locale: localeSource, theme: themeSource },
	restore: (model) => ({ ...model, creating: false, revoking: null }),
})

/** API keys with no view: `Html.component(ApiKeysLogic)` and `Native.component(ApiKeysLogic)` draw them. */
export const ApiKeysLogic = /* @__PURE__ */ ApiKeysDefinition.logic({
	init: () => ({ creating: false, ...fresh, revoking: null }),
	update: ($, message) =>
		ApiKeysMessage.match(message, {
			ClickedCreate: () => $.evolve({ creating: true, ...fresh }),
			ClosedCreate: () => (isPending($.props.outcome, "create") ? $.model : $.evolve({ creating: false })),
			UpdatedName: ({ name }) => $.evolve({ name }),
			PickedAccess: ({ access }) => $.evolve({ access: access === "write" || access === "admin" ? access : "read" }),
			PickedExpiry: ({ expires }) => $.evolve({ expires: expiryOptions.some((o) => o.value === expires) ? expires : $.model.expires }),
			SubmittedCreate: () => {
				if (isPending($.props.outcome, "create")) return $.model
				if (requiredProblem($.model.name, "") !== undefined) return $.evolve({ tried: true })
				const access = asks($.props, "access") ? $.model.access : "read"
				const expires = asks($.props, "expires") ? $.model.expires : "never"
				return $.evolve({ tried: true }).emit(ApiKeysEvents.RequestedCreate({ name: $.model.name.trim(), access, expires }))
			},
			ClickedRevoke: ({ id }) => ($.props.keys.some((k) => k.id === id) ? $.evolve({ revoking: id }) : $.model),
			ClosedRevoke: () => $.evolve({ revoking: null }),
			ConfirmedRevoke: () => ($.model.revoking === null ? $.model : $.evolve({ revoking: null }).emit(ApiKeysEvents.RequestedRevoke({ id: $.model.revoking }))),
			ClickedDoneShownOnce: () => $.evolve({ creating: false }).emit(ApiKeysEvents.RequestedForgetCreated()),
		}),
})
