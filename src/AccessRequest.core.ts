import { Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { RoleOption } from "./domain/Share.ts"
import { localeSource } from "./locale/key.ts"
import { themeSource } from "./theme/key.ts"

// Asking for access, on any host: what someone sees in place of a thing they can't open. Pick the
// access to ask for, add a note, Request access; then it says the request is waiting, or that it was
// declined and can be asked again. The browser draws it in ./AccessRequest.ts, a phone in
// ./native/AccessRequest.ts. The app sends the request and passes back where it stands.

export { RoleOption }

export const AccessRequestStatus = /* @__PURE__ */ Schema.Literals(["none", "asked", "declined"])
export type AccessRequestStatus = typeof AccessRequestStatus.Type

export const AccessRequestProps = /* @__PURE__ */ Schema.Struct({
	/** the access that can be asked for, from least to most: "Can view", "Can edit" */
	roles: Schema.Array(RoleOption),
	/** the role picked at first; the first role by default */
	defaultRole: Schema.optional(Schema.String),
	/** where the person's request stands: none yet, waiting, or declined */
	status: AccessRequestStatus,
	/** the role asked for, while the request waits */
	asked: Schema.optional(Schema.String),
	/** "You can't open this page"; a generic line by default, so a link reveals nothing */
	title: Schema.optional(Schema.String),
	/** the request is on its way: the button waits */
	busy: Schema.optional(Schema.Boolean),
	/** @deprecated Use `busy`. */
	pending: Schema.optional(Schema.Boolean),
	/** why the last request was refused, as a sentence */
	refusal: Schema.optional(Schema.NullOr(Schema.String)),
})
export type AccessRequestProps = typeof AccessRequestProps.Type

export const AccessRequestModel = /* @__PURE__ */ Schema.Struct({ role: Schema.NullOr(Schema.String), note: Schema.String })

export const AccessRequestMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	PickedRole: { role: Schema.String },
	EditedNote: { text: Schema.String },
	PressedRequest: {},
})

export const AccessRequestEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** ask for `role`, with a note for whoever answers ("" for none); pass `status: "asked"` back */
	RequestedAccess: { role: Schema.String, note: Schema.String },
})

/** The longest note a request carries. */
export const NOTE_MAX = 500

/** The role the form shows picked. */
export const pickedRole = (props: AccessRequestProps, model: { readonly role: string | null }): string | null => {
	const known = (value: string | null | undefined) => (value != null && props.roles.some((r) => r.value === value) ? value : null)
	return known(model.role) ?? known(props.defaultRole) ?? props.roles[0]?.value ?? null
}

/** Whether a request can go now: a role to ask for, none waiting, and nothing on its way. */
/** Whether the request is on its way. */
export const isBusy = (props: AccessRequestProps) => props.busy === true || props.pending === true

export const canRequest = (props: AccessRequestProps) => props.status !== "asked" && !isBusy(props) && props.roles.length > 0

/** The label of a role by value: "Can edit"; the value itself for one not offered. */
export const roleLabelOf = (props: AccessRequestProps, value: string) => props.roles.find((r) => r.value === value)?.label ?? value

const AccessRequestDefinition = /* @__PURE__ */ Component.define({
	name: "AccessRequest",
	props: AccessRequestProps,
	model: AccessRequestModel,
	message: AccessRequestMessage,
	events: AccessRequestEvents,
	reads: { locale: localeSource, theme: themeSource },
	restore: false,
})

/** Asking for access with no view: hosts finish it with `Html.component(AccessRequestLogic)` or `Native.component(AccessRequestLogic)`. */
export const AccessRequestLogic = /* @__PURE__ */ AccessRequestDefinition.logic({
	init: () => ({ role: null, note: "" }),
	update: ($, message) =>
		AccessRequestMessage.match(message, {
			PickedRole: ({ role }) => ($.props.roles.some((r) => r.value === role) ? $.evolve({ role }) : $.model),
			EditedNote: ({ text }) => $.evolve({ note: text.slice(0, NOTE_MAX) }),
			PressedRequest: () => {
				const role = pickedRole($.props, $.model)
				return canRequest($.props) && role !== null ? $.emit(AccessRequestEvents.RequestedAccess({ role, note: $.model.note.trim() })) : $.model
			},
		}),
})
