import { Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { middleTruncate } from "./domain/Format.ts"
import { localeSource } from "./locale/key.ts"
import { themeSource } from "./theme/key.ts"

// A turn's changed files, as one card: the core. Review and opening a file are requests; "+N more"
// opens the rest in place. The browser draws it in ChangeSummary.ts, a phone in native/ChangeSummary.ts.

export const ChangedFileStat = /* @__PURE__ */ Schema.Struct({
	path: Schema.String,
	additions: Schema.Number,
	deletions: Schema.Number,
	status: Schema.optional(Schema.Literals(["added", "modified", "removed", "renamed"])),
	/** the person hasn't looked at this file's change yet */
	unseen: Schema.optional(Schema.Boolean),
})
export type ChangedFileStat = typeof ChangedFileStat.Type

export const ChangeSummaryProps = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	files: Schema.Array(ChangedFileStat),
	/** files shown before "+N more"; 3 by default */
	limit: Schema.optional(Schema.Number),
	/** "Review" by default; leave `can` without "review" for no button */
	reviewLabel: Schema.optional(Schema.String),
	/** "review" shows the button; "open" makes each file a button */
	can: Schema.optional(Schema.Array(Schema.Literals(["review", "open"]))),
	agentId: Schema.optional(Schema.String),
	locale: Schema.optional(Schema.String),
})
export type ChangeSummaryProps = typeof ChangeSummaryProps.Type

export const ChangeSummaryModel = /* @__PURE__ */ Schema.Struct({ expanded: Schema.Boolean })
export type ChangeSummaryModel = typeof ChangeSummaryModel.Type

export const ChangeSummaryMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ClickedReview: {},
	ClickedFile: { path: Schema.String },
	ClickedMore: {},
})

export const ChangeSummaryEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** review the whole change */
	RequestedReview: { id: Schema.String },
	/** open one file's change */
	RequestedOpen: { id: Schema.String, path: Schema.String },
})

/** The app lets the person review the change, or open a file; both by default. */
export const can = (props: ChangeSummaryProps, what: "review" | "open") => (props.can ?? ["review", "open"]).includes(what)

/** The files, most changed first; ties keep their order. */
export const byChange = (files: ReadonlyArray<ChangedFileStat>) =>
	files.map((f, i) => ({ f, i })).sort((a, b) => (b.f.additions + b.f.deletions) - (a.f.additions + a.f.deletions) || a.i - b.i).map(({ f }) => f)

/** "src/api/" and "client.ts", with the middle of a long folder cut. */
export const splitPath = (path: string) => {
	const at = path.lastIndexOf("/")
	return at < 0 ? { dir: "", name: path } : { dir: middleTruncate(path.slice(0, at + 1), 40), name: path.slice(at + 1) }
}

const ChangeSummaryDefinition = /* @__PURE__ */ Component.define({
	name: "ChangeSummary",
	props: ChangeSummaryProps,
	model: ChangeSummaryModel,
	message: ChangeSummaryMessage,
	events: ChangeSummaryEvents,
	reads: { locale: localeSource, theme: themeSource },
})

/** The card with no view: hosts finish it with `Html.component(ChangeSummaryLogic)` or `Native.component(ChangeSummaryLogic)`. */
export const ChangeSummaryLogic = /* @__PURE__ */ ChangeSummaryDefinition.logic({
	init: () => ({ expanded: false }),
	update: ($, message) =>
		ChangeSummaryMessage.match(message, {
			ClickedReview: () => (can($.props, "review") ? $.emit(ChangeSummaryEvents.RequestedReview({ id: $.props.id })) : $.model),
			ClickedFile: ({ path }) => (can($.props, "open") && $.props.files.some((f) => f.path === path) ? $.emit(ChangeSummaryEvents.RequestedOpen({ id: $.props.id, path })) : $.model),
			ClickedMore: () => $.evolve({ expanded: !$.model.expanded }),
		}),
})
