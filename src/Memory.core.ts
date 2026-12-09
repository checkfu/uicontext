import { Component, Subscription, UiSchema } from "effect/ui"
import { Schema, Stream } from "effect"
import { MemoryAction, MemoryEntry, MemoryResetScope } from "./domain/Memory.ts"
import { Notice } from "./domain/Notice.ts"
import { Outcome } from "./domain/Outcome.ts"
import { localeSource } from "./locale/key.ts"
import { countLabel, labels } from "./locale/labels.ts"
import { memoryLabels } from "./locale/en/memory.ts"
import { makeRequestNonce } from "./RequestNonce.ts"
import { themeSource } from "./theme/key.ts"

const { t } = labels(memoryLabels)

// Memory's core: what an agent remembers in one scope, and the rules for correcting, forgetting,
// approving and resetting it. It runs on any host: the browser draws it in ./Memory.ts, a phone in
// ./native/Memory.ts. The app owns the memory; every change is an event, and the entries come back
// through props.

export { MemoryAction, MemoryEntry, MemoryResetScope }

/** A file picked to import: a browser's File; a host without one never sends any. */
const PickedFile = /* @__PURE__ */ Schema.declare((u): u is File => typeof File !== "undefined" && u instanceof File, { expected: "File" })

export const MemoryViewerProps = /* @__PURE__ */ Schema.Struct({
	/** identifies the memory in the events it sends */
	id: Schema.String,
	/** the list's heading: "What the agent remembers" */
	label: Schema.String,
	/** the host's title already names the list: the heading is read aloud but not shown */
	hideLabel: Schema.optional(Schema.Boolean),
	/** what the agent remembers, each with where it came from and when */
	entries: Schema.Array(MemoryEntry),
	/** "loading" shows a placeholder; "ready" by default */
	status: Schema.optional(Schema.Literals(["loading", "ready"])),
	/** the memory switch: on, off (entries kept), or locked by an admin with the reason */
	memory: Schema.optional(
		Schema.Struct({
			state: Schema.Literals(["on", "off", "locked"]),
			label: Schema.optional(Schema.String),
			note: Schema.optional(Schema.String),
		}),
	),
	/** a banner: memory paused elsewhere, changes apply to another product too */
	notice: Schema.optional(Notice),
	/** what shows when it remembers nothing */
	empty: Schema.optional(Schema.Struct({ title: Schema.String, hint: Schema.optionalKey(Schema.String) })),
	/** what this person may do: correct, forget, approve, reset, and import notes from files */
	can: Schema.Array(MemoryAction),
	/** what reset removes: "Everything the agent remembers about you, here and in the app." */
	resetText: Schema.optional(Schema.String),
	/** The final confirmation scope when the displayed entries do not describe the whole reset. */
	resetScope: Schema.optional(MemoryResetScope),
	/**
	 * Pass null to opt in before editing, then answer each RequestedCorrect using its request:
	 * Accepted closes the editor, Refused keeps the draft and shows the reason.
	 */
	outcome: Schema.optional(Schema.NullOr(Outcome)),
	/** the reader's time zone, for when each entry was learned */
	timeZone: Schema.String,
	/** formats times shown; the reader's own when left out */
	locale: Schema.optional(Schema.String),
	/** the request in flight, such as forgetting an entry: its buttons show busy */
	pending: Schema.optional(Schema.NullOr(Schema.Struct({ action: Schema.String, entry: Schema.optional(Schema.String) }))),
	/** why the last request was refused, as a sentence */
	refusal: Schema.optional(Schema.NullOr(Schema.String)),
	/** the id agents see this memory by; `memory:<id>` when left out */
	agentId: Schema.optional(Schema.String),
})
export type MemoryViewerProps = typeof MemoryViewerProps.Type

export const MemoryViewerModel = /* @__PURE__ */ Schema.Struct({
	nonce: Schema.String,
	seq: Schema.Number,
	editing: Schema.NullOr(
		Schema.Struct({
			id: Schema.String,
			draft: Schema.String,
			tracking: Schema.optional(
				Schema.Struct({
					baseText: Schema.String,
					baseRevision: Schema.optional(Schema.String),
					request: Schema.NullOr(Schema.String),
					refusal: Schema.NullOr(Schema.String),
				}),
			),
		}),
	),
	/** the entry waiting for "Forget" */
	forgetting: Schema.NullOr(Schema.String),
	/** reset asks twice: 1 is the first question, 2 the last */
	resetting: Schema.Number,
	/** what the person typed in the search box: entries whose text, group, source or author match */
	query: Schema.String,
	/** pages drawn past the first: hundreds of entries draw a page at a time */
	pages: Schema.optional(Schema.Number),
})
export type MemoryViewerModel = typeof MemoryViewerModel.Type

export const MemoryViewerMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ClickedCorrect: { entry: Schema.String },
	UpdatedDraft: { text: Schema.String },
	SubmittedCorrection: {},
	SettledCorrection: { outcome: Outcome },
	/** `entry` is the one being corrected, so a host can move focus when it is no longer shown */
	ClickedCancelCorrection: { entry: Schema.optional(Schema.String) },
	ClickedForget: { entry: Schema.String },
	ConfirmedForget: {},
	ClickedApprove: { entry: Schema.String },
	ClickedReject: { entry: Schema.String },
	ToggledMemory: { on: Schema.Boolean },
	ClickedReset: {},
	ContinuedReset: {},
	ConfirmedReset: {},
	ClickedCancel: {},
	UpdatedQuery: { query: Schema.String },
	ClickedClearQuery: {},
	ClickedMore: {},
	PickedImport: { files: Schema.Array(PickedFile) },
})

export const MemoryViewerEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** the person corrected an entry's text */
	RequestedCorrect: {
		id: Schema.String,
		entry: Schema.String,
		text: Schema.String,
		request: Schema.optionalKey(Schema.String),
		baseRevision: Schema.optionalKey(Schema.String),
	},
	/** the person confirmed forgetting an entry */
	RequestedForget: { id: Schema.String, entry: Schema.String },
	/** the person kept an entry the agent proposed */
	RequestedApprove: { id: Schema.String, entry: Schema.String },
	/** the person turned down an entry the agent proposed */
	RequestedReject: { id: Schema.String, entry: Schema.String },
	/** the person switched memory on or off */
	RequestedMemory: { id: Schema.String, on: Schema.Boolean },
	/** the person confirmed, twice, forgetting everything */
	RequestedReset: { id: Schema.String },
	/** the person picked files of notes to import (Markdown, text or JSON); the app reads and adds them */
	RequestedImport: { id: Schema.String, files: Schema.Array(PickedFile) },
})

/** Whether an entry matches the search, by its text, group, source or author, ignoring case. */
export const memoryMatches = (entry: MemoryEntry, query: string) => {
	const q = query.trim().toLowerCase()
	if (q === "") return true
	return [entry.text, entry.group, entry.source?.label, entry.author].some((v) => v !== undefined && v.toLowerCase().includes(q))
}

/** Entries drawn at first, and how many more each Show more draws. */
export const MEMORY_PAGE = 100

/**
 * What the list draws: the entries matching the search, those to review first, then the rest under
 * their groups, a page at a time. `more` counts the matching entries not drawn yet, `next` how many Show more draws.
 */
export const memoryPage = (m: MemoryViewerModel, p: MemoryViewerProps) => {
	const shown = p.entries.filter((e) => memoryMatches(e, m.query))
	const review = shown.filter((e) => e.state === "proposed")
	const drawn = [...review, ...shown.filter((e) => e.state === "remembered")].slice(0, ((m.pages ?? 0) + 1) * MEMORY_PAGE)
	const groups: Array<{ readonly name: string | undefined; readonly entries: Array<MemoryEntry> }> = []
	for (const e of drawn) {
		if (e.state !== "remembered") continue
		const found = groups.find((g) => g.name === e.group)
		if (found !== undefined) found.entries.push(e)
		else groups.push({ name: e.group, entries: [e] })
	}
	return { shown: shown.length, review: review.length, proposed: drawn.filter((e) => e.state === "proposed"), groups, more: shown.length - drawn.length, next: Math.min(MEMORY_PAGE, shown.length - drawn.length) }
}

export const idle = (p: MemoryViewerProps) => (p.pending ?? null) === null
export const entryOf = (p: MemoryViewerProps, id: string) => p.entries.find((e) => e.id === id)
export const may = (p: MemoryViewerProps, action: MemoryAction, entry: string) => {
	const e = entryOf(p, entry)
	return (
		e !== undefined &&
		e.readOnly === undefined &&
		p.can.includes(action) &&
		idle(p) &&
		(action === "approve" ? e.state === "proposed" : e.state === "remembered")
	)
}
export const resetCount = (p: MemoryViewerProps) =>
	p.resetScope?.count ??
	(p.resetScope?.description === undefined ? p.entries.filter((e) => e.state === "remembered").length : undefined)

export const hasResetScope = (p: MemoryViewerProps) =>
	p.resetScope?.count !== undefined || p.resetScope?.description !== undefined

export const canReset = (p: MemoryViewerProps) =>
	p.can.includes("reset") &&
	idle(p) &&
	(hasResetScope(p)
		? p.status !== "loading" && (p.resetScope?.count ?? 1) > 0
		: p.entries.some((e) => e.state === "remembered" && e.readOnly === undefined))

export const resetDescription = (from: object, p: MemoryViewerProps) => {
	if (p.resetScope?.description !== undefined) return p.resetScope.description
	return t(from, "memory.removesForGood", { entries: countLabel(from, resetCount(p) ?? 0, "entry") })
}

export const resetTarget = (p: MemoryViewerProps): Schema.Json => {
	const count = resetCount(p)
	const scope = p.resetScope?.description
	if (scope === undefined) return { id: p.id, entries: count ?? 0 }
	return count === undefined ? { id: p.id, scope } : { id: p.id, entries: count, scope }
}

export const canSwitch = (p: MemoryViewerProps) => p.memory !== undefined && p.memory.state !== "locked" && idle(p)
export const savingCorrection = (m: MemoryViewerModel) => m.editing?.tracking?.request != null
export const correctionHidden = (m: MemoryViewerModel, p: MemoryViewerProps) =>
	m.editing !== null && (p.status === "loading" || entryOf(p, m.editing.id) === undefined)
export const canStartCorrection = (m: MemoryViewerModel, p: MemoryViewerProps, entry: string) =>
	m.editing?.tracking === undefined && may(p, "correct", entry)
export const canSubmit = (m: MemoryViewerModel, p: MemoryViewerProps) =>
	m.editing !== null &&
	may(p, "correct", m.editing.id) &&
	!savingCorrection(m) &&
	m.editing.draft.trim() !== "" &&
	m.editing.draft.trim() !== (m.editing.tracking?.baseText ?? entryOf(p, m.editing.id)?.text)

const MemoryViewerDefinition = /* @__PURE__ */ Component.define({
	name: "MemoryViewer",
	props: MemoryViewerProps,
	model: MemoryViewerModel,
	message: MemoryViewerMessage,
	events: MemoryViewerEvents,
	reads: { locale: localeSource, theme: themeSource },
	restore: (model) => ({ ...model, nonce: makeRequestNonce() }),
})

/**
 * Memory with no view: hosts finish it with `Html.component(MemoryViewerLogic)` or
 * `Native.component(MemoryViewerLogic)`. A correction's outcome comes back through `outcome` and
 * settles the open editor.
 */
export const MemoryViewerLogic = /* @__PURE__ */ MemoryViewerDefinition.logic({
	init: () => ({ nonce: makeRequestNonce(), seq: 0, editing: null, forgetting: null, resetting: 0, query: "" }),
	subscriptions: ($) => {
		const outcome = $.props.outcome
		return [
			outcome != null &&
				outcome._tag !== "Pending" &&
				outcome.request === $.model.editing?.tracking?.request &&
				Subscription.make("memory-correction-outcome", outcome.request, () =>
					Stream.make(MemoryViewerMessage.SettledCorrection({ outcome })),
				),
		]
	},
	update: ($, message) =>
		MemoryViewerMessage.match(message, {
			ClickedCorrect: ({ entry }) => {
				const current = entryOf($.props, entry)
				if (current === undefined || !canStartCorrection($.model, $.props, entry)) return $.model
				const editing = { id: entry, draft: current.text }
				return $.evolve({
					editing: $.props.outcome === undefined
						? editing
						: {
								...editing,
								tracking: {
									baseText: current.text,
									baseRevision: current.revision,
									request: null,
									refusal: null,
								},
							},
				})
			},
			UpdatedDraft: ({ text }) => {
				const { editing } = $.model
				return editing === null || savingCorrection($.model) ? $.model : $.evolve({ editing: { ...editing, draft: text } })
			},
			SubmittedCorrection: () => {
				const { editing } = $.model
				if (editing === null || !canSubmit($.model, $.props)) return $.model
				const correction = { id: $.props.id, entry: editing.id, text: editing.draft.trim() }
				const { tracking } = editing
				if (tracking === undefined) {
					return $.evolve({ editing: null }).emit(MemoryViewerEvents.RequestedCorrect(correction))
				}
				const request = `${$.model.nonce}.${$.model.seq}`
				const submitted = { ...correction, request }
				return $.evolve({
					seq: $.model.seq + 1,
					editing: { ...editing, tracking: { ...tracking, request, refusal: null } },
				}).emit(
					MemoryViewerEvents.RequestedCorrect(
						tracking.baseRevision === undefined ? submitted : { ...submitted, baseRevision: tracking.baseRevision },
					),
				)
			},
			SettledCorrection: ({ outcome }) => {
				const { editing } = $.model
				const tracking = editing?.tracking
				if (editing === null || tracking === undefined || tracking.request !== outcome.request || outcome._tag === "Pending") {
					return $.model
				}
				return $.evolve({
					editing: outcome._tag === "Accepted"
						? null
						: { ...editing, tracking: { ...tracking, request: null, refusal: outcome.reason } },
				})
			},
			ClickedCancelCorrection: () => {
				if (savingCorrection($.model)) return $.model
				return $.evolve({ editing: null })
			},
			ClickedForget: ({ entry }) => (may($.props, "forget", entry) ? $.evolve({ forgetting: entry }) : $.model),
			ConfirmedForget: () => {
				const entry = $.model.forgetting
				return entry !== null && may($.props, "forget", entry)
					? $.evolve({ forgetting: null }).emit(MemoryViewerEvents.RequestedForget({ id: $.props.id, entry }))
					: $.evolve({ forgetting: null })
			},
			ClickedApprove: ({ entry }) =>
				may($.props, "approve", entry) ? $.emit(MemoryViewerEvents.RequestedApprove({ id: $.props.id, entry })) : $.model,
			ClickedReject: ({ entry }) =>
				may($.props, "approve", entry) ? $.emit(MemoryViewerEvents.RequestedReject({ id: $.props.id, entry })) : $.model,
			ToggledMemory: ({ on }) => (canSwitch($.props) ? $.emit(MemoryViewerEvents.RequestedMemory({ id: $.props.id, on })) : $.model),
			ClickedReset: () => (canReset($.props) ? $.evolve({ resetting: 1 }) : $.model),
			ContinuedReset: () => ($.model.resetting === 1 && canReset($.props) ? $.evolve({ resetting: 2 }) : $.model),
			ConfirmedReset: () =>
				$.model.resetting === 2 && canReset($.props)
					? $.evolve({ resetting: 0 }).emit(MemoryViewerEvents.RequestedReset({ id: $.props.id }))
					: $.evolve({ resetting: 0 }),
			ClickedCancel: () => $.evolve({ forgetting: null, resetting: 0 }),
			// a new search starts from its first page
			UpdatedQuery: ({ query }) => $.evolve({ query, pages: 0 }),
			ClickedClearQuery: () => $.evolve({ query: "", pages: 0 }),
			ClickedMore: () => (memoryPage($.model, $.props).more > 0 ? $.evolve({ pages: ($.model.pages ?? 0) + 1 }) : $.model),
			PickedImport: ({ files }) =>
				files.length > 0 && $.props.can.includes("import") && idle($.props)
					? $.emit(MemoryViewerEvents.RequestedImport({ id: $.props.id, files }))
					: $.model,
		}),
})
