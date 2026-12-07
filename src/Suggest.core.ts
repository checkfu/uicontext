import { Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { Can } from "./domain/Permission.ts"
import { SuggestValue } from "./domain/Proposal.ts"
import { localeSource } from "./locale/key.ts"
import { themeSource } from "./theme/key.ts"

// The suggestion's core: the value an AI proposes, where it stands, and when a person may accept,
// dismiss or undo it. It runs on any host. The browser draws it as a chip or a card with a Why
// popover (./Suggest.ts), native as a chip with buttons a thumb can reach and Why in a sheet
// (./native/Suggest.ts).

export { SuggestValue }

export const SuggestStatus = /* @__PURE__ */ Schema.Literals([
	/** the model is still working */
	"processing",
	/** it ran and found nothing */
	"none",
	"pending",
	"accepted",
	"auto-applied",
	"dismissed",
	/** it was applied, then taken back: neutral, with no actions but an optional re-apply (`reapply`) */
	"undone",
	/** the target changed, or left the place where suggestions apply */
	"stale",
	/** the value can't be used any more (the person left the team) */
	"unavailable",
])
export type SuggestStatus = typeof SuggestStatus.Type

export const SuggestProps = /* @__PURE__ */ Schema.Struct({
	/** this suggestion's id for agents, unique on the page; `suggestion:<id>` when left out */
	agentId: Schema.optional(Schema.String),
	/** identifies the suggestion in the events it sends */
	id: Schema.String,
	/** the property it would set: "Assignee" */
	field: Schema.String,
	/** the value it would set, with its label and glyph */
	value: SuggestValue,
	/** other values the model considered, offered after the main one */
	alternatives: Schema.optional(Schema.Array(SuggestValue)),
	/** where it stands: processing, pending, accepted, auto-applied, dismissed, undone, stale or unavailable */
	status: SuggestStatus,
	/** the model's reason; leave out until loaded (the chip reports `RequestedOpenWhy`) */
	reason: Schema.optional(Schema.String),
	/** the reason is being fetched: Why shows a placeholder */
	reasonLoading: Schema.optional(Schema.Boolean),
	/** what made it: "Triage Intelligence" */
	source: Schema.optional(Schema.String),
	/** "accept" shows Accept; leave it out of the list for a viewer, or the agent that made it. Allowed when left out. */
	can: Schema.optional(Can(["accept"])),
	/** the accept button's label; "Accept" by default */
	acceptLabel: Schema.optional(Schema.String),
	/** the dismiss button's label; "Dismiss" by default */
	dismissLabel: Schema.optional(Schema.String),
	/** an undone suggestion may be applied again: the button's label ("Apply again"); it asks with `RequestedAccept` */
	reapply: Schema.optional(Schema.String),
	/** a card's heading: "Want me to look into this?" */
	title: Schema.optional(Schema.String),
	/** a compact chip beside the property, or a card with a title and actions; "chip" by default */
	layout: Schema.optional(Schema.Literals(["chip", "card"])),
	/** more choices on a card: "Don't suggest in this channel" */
	actions: Schema.optional(Schema.Array(Schema.Struct({ id: Schema.String, label: Schema.String }))),
	/** why the last request was refused, as a sentence */
	notice: Schema.optional(Schema.String),
})
export type SuggestProps = typeof SuggestProps.Type

export const SuggestModel = /* @__PURE__ */ Schema.Struct({
	whyOpen: Schema.Boolean,
	acting: Schema.NullOr(Schema.Literals(["accept", "dismiss", "undo"])),
})
export type SuggestModel = typeof SuggestModel.Type

export const SuggestMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ClickedAccept: { value: Schema.String },
	ClickedDismiss: {},
	ClickedUndo: {},
	ToggledWhy: { open: Schema.Boolean },
	ClickedAction: { action: Schema.String },
})

export const SuggestEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** the person accepted the suggested value or an alternative */
	RequestedAccept: { id: Schema.String, value: Schema.String },
	/** the person dismissed the suggestion */
	RequestedDismiss: { id: Schema.String },
	/** undo an auto-applied value: the app clears or restores the property */
	RequestedUndo: { id: Schema.String },
	/** the reason was asked for; load it if `reason` is missing */
	RequestedOpenWhy: { id: Schema.String },
	/** the person picked one of a card's `actions` */
	RequestedAction: { id: Schema.String, action: Schema.String },
})

export const values = (props: SuggestProps) => [props.value, ...(props.alternatives ?? [])]
export const acceptable = (props: SuggestProps) =>
	(props.can === undefined || props.can.includes("accept")) && (props.status === "pending" || (props.status === "undone" && props.reapply !== undefined))

/** The request that's out and not yet answered: the status hasn't moved and the app gave no notice. */
export const waitingOn = (model: SuggestModel, p: SuggestProps) =>
	model.acting !== null &&
	p.notice === undefined &&
	((model.acting === "undo" && p.status === "auto-applied") ||
		(model.acting === "accept" && p.status === "undone") ||
		(model.acting !== "undo" && p.status === "pending"))
		? model.acting
		: null

/** What a settled suggestion says. */
export const OUTCOME: Partial<Record<SuggestStatus, string>> = {
	accepted: "Accepted",
	dismissed: "Dismissed",
	undone: "Undone",
	stale: "No longer applies",
	unavailable: "No longer available",
	none: "No suggestions",
}

const SuggestDefinition = /* @__PURE__ */ Component.define({
	name: "Suggest",
	props: SuggestProps,
	model: SuggestModel,
	message: SuggestMessage,
	events: SuggestEvents,
	reads: { locale: localeSource, theme: themeSource },
	slots: ["detail"],
})

/** The suggestion with no view: hosts finish it with `Html.component(SuggestLogic)` or `Native.component(SuggestLogic)`. */
export const SuggestLogic = SuggestDefinition.logic({
	init: () => ({ whyOpen: false, acting: null }),
	update: ($, message) =>
		SuggestMessage.match(message, {
			ClickedAccept: ({ value }) =>
				acceptable($.props) && values($.props).some((v) => v.value === value)
					? $.evolve({ acting: "accept", whyOpen: false }).emit(SuggestEvents.RequestedAccept({ id: $.props.id, value }))
					: $.model,
			ClickedDismiss: () =>
				$.props.status === "pending"
					? $.evolve({ acting: "dismiss", whyOpen: false }).emit(SuggestEvents.RequestedDismiss({ id: $.props.id }))
					: $.model,
			ClickedUndo: () =>
				$.props.status === "auto-applied"
					? $.evolve({ acting: "undo" }).emit(SuggestEvents.RequestedUndo({ id: $.props.id }))
					: $.model,
			ToggledWhy: ({ open }) =>
				open && !$.model.whyOpen
					? $.evolve({ whyOpen: true }).emit(SuggestEvents.RequestedOpenWhy({ id: $.props.id }))
					: $.evolve({ whyOpen: open }),
			ClickedAction: ({ action }) =>
				($.props.actions ?? []).some((a) => a.id === action)
					? $.emit(SuggestEvents.RequestedAction({ id: $.props.id, action }))
					: $.model,
		}),
})
