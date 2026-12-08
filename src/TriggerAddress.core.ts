import { Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { localeSource } from "./locale/key.ts"
import { themeSource } from "./theme/key.ts"

// What a trigger's address is, on any host: the webhook URL or email address an automation listens
// at, to copy; whether anything has arrived yet; and making a new one, which asks first because the
// old one stops working. The browser's view is TriggerAddress.ts, the phone's native/TriggerAddress.ts.

export const TriggerAddressKind = /* @__PURE__ */ Schema.Literals(["webhook", "email"])
export type TriggerAddressKind = typeof TriggerAddressKind.Type

export const TriggerAddressProps = /* @__PURE__ */ Schema.Struct({
	kind: TriggerAddressKind,
	/** the address, or null while it loads or when it can't be had (say why in `unavailable`) */
	address: Schema.NullOr(Schema.String),
	/** why there's no address: "Email isn't set up for this workspace." */
	unavailable: Schema.optional(Schema.String),
	/** nothing has arrived yet: says it's waiting */
	waiting: Schema.optional(Schema.Boolean),
	/** when the last one arrived, in words: "2 minutes ago" */
	last: Schema.optional(Schema.String),
	/** shows New address, which replaces it after a confirmation */
	rotatable: Schema.optional(Schema.Boolean),
})
export type TriggerAddressProps = typeof TriggerAddressProps.Type

export const TriggerAddressModel = /* @__PURE__ */ Schema.Struct({ confirming: Schema.Boolean })

export const TriggerAddressMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ClickedNewAddress: {},
	ConfirmedNewAddress: {},
	CancelledNewAddress: {},
})

export const TriggerAddressEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** replace the address; the old one stops working */
	RequestedNewAddress: {},
})

/** Whether New address shows: it can be replaced, and there's one to replace. */
export const canRotate = (props: TriggerAddressProps) => props.rotatable === true && props.address !== null

const TriggerAddressDefinition = /* @__PURE__ */ Component.define({
	name: "TriggerAddress",
	props: TriggerAddressProps,
	model: TriggerAddressModel,
	message: TriggerAddressMessage,
	events: TriggerAddressEvents,
	reads: { locale: localeSource, theme: themeSource },
})

export const TriggerAddressLogic = /* @__PURE__ */ TriggerAddressDefinition.logic({
	init: () => ({ confirming: false }),
	update: ($, message) =>
		TriggerAddressMessage.match(message, {
			ClickedNewAddress: () => (canRotate($.props) ? $.evolve({ confirming: true }) : $.model),
			ConfirmedNewAddress: () => ($.model.confirming && canRotate($.props) ? $.evolve({ confirming: false }).emit(TriggerAddressEvents.RequestedNewAddress()) : $.evolve({ confirming: false })),
			CancelledNewAddress: () => $.evolve({ confirming: false }),
		}),
})
