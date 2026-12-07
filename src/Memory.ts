import { Component, Subscription, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema, Stream } from "effect"
import * as Agent from "./agent/Agent.ts"
import { Button, buttonStyle, ButtonLabel } from "./Button.ts"
import { field } from "./FormControls.ts"
import { Outcome } from "./domain/Outcome.ts"
import { sx } from "./Sx.ts"
import { color, corner, elevation, font, motion, space, stroke } from "./tokens.stylex.ts"
import { touchArea } from "./touch.stylex.ts"
import { makeRequestNonce } from "./RequestNonce.ts"
import { EmptyState } from "./States.ts"
import { SkeletonList } from "./Skeleton.ts"
import { ConfirmDialog } from "./Dialog.ts"
import { formatDateTime } from "./domain/Time.ts"
import { Notice } from "./domain/Notice.ts"
import { StatusBadge } from "./StatusBadge.ts"
import { Callout } from "./Callout.ts"
import { countLabel, labels, localeSource, withLocale } from "./Locale.ts"
import { memoryLabels } from "./locale/en/memory.ts"

const { t } = labels(memoryLabels)

// Memory: what an agent remembers in one scope. Each entry says what it is, where it came from and
// when. A person corrects it in place, forgets it (after a confirmation that quotes it), approves or
// rejects an entry the agent proposed, turns memory on or off, and resets all of it in two steps.
//
// The app owns the memory; every change is an event, and the entries come back through props.

export const MemoryEntry = Schema.Struct({
	id: Schema.String,
	text: Schema.String,
	/** An opaque application revision for the displayed text. */
	revision: Schema.optional(Schema.String),
	state: Schema.Literals(["remembered", "proposed"]),
	/** where it came from: the chat, page or thread */
	source: Schema.optional(Schema.Struct({ label: Schema.String, href: Schema.optional(Schema.String) })),
	/** ISO 8601 */
	savedAt: Schema.optional(Schema.String),
	/** "Taught by Grace", "Saved in #sales" */
	author: Schema.optional(Schema.String),
	/** heading it sits under: "Channel notes", "Workspace notes" */
	group: Schema.optional(Schema.String),
	/** why this entry can't be changed here: "Workspace notes are read-only in a private channel" */
	readOnly: Schema.optional(Schema.String),
	error: Schema.optional(Schema.String),
})
export type MemoryEntry = typeof MemoryEntry.Type

export const MemoryAction = Schema.Literals(["correct", "forget", "approve", "reset", "import"])
export type MemoryAction = typeof MemoryAction.Type

export const MemoryResetScope = Schema.Struct({
	/** The authoritative number of remembered entries affected by reset, across pages. */
	count: Schema.optional(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))),
	/** What the last confirmation says will be removed, for the person and the agent. */
	description: Schema.optional(Schema.NonEmptyString),
})
export type MemoryResetScope = typeof MemoryResetScope.Type

export const MemoryViewerProps = Schema.Struct({
	/** identifies the memory in the events it sends */
	id: Schema.String,
	/** the list's heading: "What the agent remembers" */
	label: Schema.String,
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

const MemoryViewerModel = Schema.Struct({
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
})
type MemoryViewerModel = typeof MemoryViewerModel.Type

const MemoryViewerMessage = UiSchema.TaggedEnum({
	ClickedCorrect: { entry: Schema.String },
	UpdatedDraft: { text: Schema.String },
	SubmittedCorrection: {},
	SettledCorrection: { outcome: Outcome },
	ClickedCancelCorrection: {},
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
	PickedImport: { files: Schema.Array(Schema.instanceOf(File)) },
})

export const MemoryViewerEvents = UiSchema.TaggedEnum({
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
	RequestedImport: { id: Schema.String, files: Schema.Array(Schema.instanceOf(File)) },
})

/** Whether an entry matches the search, by its text, group, source or author, ignoring case. */
export const memoryMatches = (entry: MemoryEntry, query: string) => {
	const q = query.trim().toLowerCase()
	if (q === "") return true
	return [entry.text, entry.group, entry.source?.label, entry.author].some((v) => v !== undefined && v.toLowerCase().includes(q))
}

const idle = (p: MemoryViewerProps) => (p.pending ?? null) === null
const entryOf = (p: MemoryViewerProps, id: string) => p.entries.find((e) => e.id === id)
const may = (p: MemoryViewerProps, action: MemoryAction, entry: string) => {
	const e = entryOf(p, entry)
	return (
		e !== undefined &&
		e.readOnly === undefined &&
		p.can.includes(action) &&
		idle(p) &&
		(action === "approve" ? e.state === "proposed" : e.state === "remembered")
	)
}
const resetCount = (p: MemoryViewerProps) =>
	p.resetScope?.count ??
	(p.resetScope?.description === undefined ? p.entries.filter((e) => e.state === "remembered").length : undefined)

const hasResetScope = (p: MemoryViewerProps) =>
	p.resetScope?.count !== undefined || p.resetScope?.description !== undefined

const canReset = (p: MemoryViewerProps) =>
	p.can.includes("reset") &&
	idle(p) &&
	(hasResetScope(p)
		? p.status !== "loading" && (p.resetScope?.count ?? 1) > 0
		: p.entries.some((e) => e.state === "remembered" && e.readOnly === undefined))

const resetDescription = (from: object, p: MemoryViewerProps) => {
	if (p.resetScope?.description !== undefined) return p.resetScope.description
	return t(from, "memory.removesForGood", { entries: countLabel(from, resetCount(p) ?? 0, "entry") })
}

const resetTarget = (p: MemoryViewerProps): Schema.Json => {
	const count = resetCount(p)
	const scope = p.resetScope?.description
	if (scope === undefined) return { id: p.id, entries: count ?? 0 }
	return count === undefined ? { id: p.id, scope } : { id: p.id, entries: count, scope }
}

const canSwitch = (p: MemoryViewerProps) => p.memory !== undefined && p.memory.state !== "locked" && idle(p)
const savingCorrection = (m: MemoryViewerModel) => m.editing?.tracking?.request != null
const correctionHidden = (m: MemoryViewerModel, p: MemoryViewerProps) =>
	m.editing !== null && (p.status === "loading" || entryOf(p, m.editing.id) === undefined)
const canStartCorrection = (m: MemoryViewerModel, p: MemoryViewerProps, entry: string) =>
	m.editing?.tracking === undefined && may(p, "correct", entry)
const canSubmit = (m: MemoryViewerModel, p: MemoryViewerProps) =>
	m.editing !== null &&
	may(p, "correct", m.editing.id) &&
	!savingCorrection(m) &&
	m.editing.draft.trim() !== "" &&
	m.editing.draft.trim() !== (m.editing.tracking?.baseText ?? entryOf(p, m.editing.id)?.text)

/** Agents read what's remembered, correct and approve entries; forgetting and resetting need a person's confirmation. */
const MemoryViewerAgent = Agent.contract({
	component: "MemoryViewer",
	message: MemoryViewerMessage,
	id: (props: MemoryViewerProps) => props.agentId ?? `memory:${props.id}`,
	label: (_model: MemoryViewerModel, props: MemoryViewerProps) => props.label,
	snapshot: {
		schema: Schema.Struct({
			memory: Schema.NullOr(Schema.String),
			entries: Schema.Array(Schema.Struct({ id: Schema.String, text: Schema.String, state: Schema.String })),
			more: Schema.Number,
			editing: Schema.NullOr(Schema.String),
			pending: Schema.NullOr(Schema.String),
			refusal: Schema.NullOr(Schema.String),
		}),
		from: (m: MemoryViewerModel, p: MemoryViewerProps) => ({
			memory: p.memory?.state ?? null,
			entries: p.entries.slice(0, 20).map((e) => ({
				id: e.id,
				text: e.text.length > 160 ? `${e.text.slice(0, 160)}…` : e.text,
				state: e.readOnly === undefined ? e.state : `${e.state}, read-only`,
			})),
			more: Math.max(0, p.entries.length - 20),
			editing: m.editing?.id ?? null,
			pending: p.pending?.action ?? (savingCorrection(m) ? "correct" : null),
			refusal: m.editing?.tracking?.refusal ?? p.refusal ?? null,
		}),
	},
	choices: (_m: MemoryViewerModel, p: MemoryViewerProps) => p.entries.map((e) => ({ value: e.id, label: e.text.slice(0, 80) })),
	actions: {
		ClickedCorrect: {
			description: "Start correcting an entry by id",
			check: (m, p, message: { readonly entry: string }) =>
				canStartCorrection(m, p, message.entry) ? undefined : `${message.entry} can't be corrected.`,
		},
		UpdatedDraft: { description: "Type the corrected text", enabled: (m) => m.editing !== null && !savingCorrection(m) },
		SubmittedCorrection: { description: "Save the correction", enabled: (m, p) => canSubmit(m, p) },
		ClickedForget: {
			description: "Ask to forget an entry by id (opens the confirmation)",
			enabled: (m, p) => m.forgetting === null && p.can.includes("forget"),
			check: (_m, p, message: { readonly entry: string }) =>
				may(p, "forget", message.entry) ? undefined : `${message.entry} can't be forgotten here.`,
		},
		ConfirmedForget: {
			description: "Forget the entry being confirmed. Name it as your target.",
			consequential: true,
			enabled: (m, p) => m.forgetting !== null && may(p, "forget", m.forgetting),
			target: (m, p) => ({ id: m.forgetting, text: m.forgetting === null ? null : (entryOf(p, m.forgetting)?.text ?? null) }),
		},
		ClickedApprove: {
			description: "Approve an entry the agent proposed",
			check: (_m, p, message: { readonly entry: string }) =>
				may(p, "approve", message.entry) ? undefined : `${message.entry} isn't waiting for approval.`,
		},
		ClickedReject: {
			description: "Reject an entry the agent proposed",
			check: (_m, p, message: { readonly entry: string }) =>
				may(p, "approve", message.entry) ? undefined : `${message.entry} isn't waiting for approval.`,
		},
		ToggledMemory: { description: "Turn memory on or off", enabled: (_m, p) => canSwitch(p) },
		ClickedReset: { description: "Ask to reset all memory (asks twice)", enabled: (m, p) => m.resetting === 0 && canReset(p) },
		ContinuedReset: { description: "Answer the first reset question", enabled: (m, p) => m.resetting === 1 && canReset(p) },
		ConfirmedReset: {
			description: "Reset all memory. It can't be undone. Name the memory as your target.",
			consequential: true,
			enabled: (m, p) => m.resetting === 2 && canReset(p),
			target: (_m, p) => resetTarget(p),
		},
	},
})

const styles = stylex.create({
	wrap: { display: "flex", flexDirection: "column", gap: space.lg, maxWidth: 680, color: color.fg, fontSize: font.base },
	head: { display: "flex", alignItems: "flex-start", gap: space.md, flexWrap: "wrap" },
	tools: { display: "flex", alignItems: "center", gap: space.sm, flexWrap: "wrap" },
	search: { flexGrow: 1, flexBasis: "12rem", minWidth: 0 },
	importLabel: { position: "relative", ":focus-within": { outline: `2px solid ${color.focusRing}`, outlineOffset: 2 } },
	// the file input covers its label, so a click anywhere on it opens the picker
	fileInput: { position: "absolute", inset: 0, opacity: 0, cursor: "pointer", fontSize: 0 },
	headText: { display: "flex", flexDirection: "column", gap: space.xxs, flexGrow: 1, minWidth: 0 },
	h: { margin: 0, fontSize: font.lg, fontWeight: 600, letterSpacing: "-0.01em" },
	sub: { margin: 0, fontSize: font.sm, color: color.muted },
	switch: { display: "inline-flex", alignItems: "center", gap: space.sm, fontSize: font.sm, cursor: "pointer" },
	// a native checkbox drawn as a switch; role=switch says what it is
	toggle: {
		appearance: "none",
		position: "relative",
		flexShrink: 0,
		width: 32,
		height: 18,
		// a finger gets 44px around it
		"::after": { content: touchArea.content, position: "absolute", insetInline: touchArea.reach, insetBlock: touchArea.reach },
		margin: 0,
		borderRadius: corner.pill,
		backgroundColor: { default: color.controlLine, ":checked": color.accent },
		cursor: { default: "pointer", ":disabled": "not-allowed" },
		opacity: { default: 1, ":disabled": 0.5 },
		transitionProperty: "background-color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: 2,
		"::before": {
			content: '""',
			position: "absolute",
			top: 2,
			insetInlineStart: 2,
			width: 14,
			height: 14,
			borderRadius: corner.pill,
			backgroundColor: color.panel,
			boxShadow: elevation.control,
			transitionProperty: "translate",
			transitionDuration: motion.move,
			transitionTimingFunction: motion.easeInOut,
		},
		":checked::before": { translate: "14px 0" },
	},
	group: { display: "flex", flexDirection: "column", gap: 0, margin: 0 },
	groupHead: {
		margin: 0,
		paddingBottom: space.sm,
		borderBottomWidth: stroke.hairline,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
		fontSize: font.sm,
		fontWeight: 500,
		color: color.muted,
	},
	list: { display: "flex", flexDirection: "column", margin: 0, padding: 0, listStyle: "none" },
	entry: {
		display: "flex",
		flexDirection: "column",
		gap: space.sm,
		paddingBlock: space.lg,
		borderBottomWidth: stroke.hairline,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
	},
	// a suggested memory waits in a well until someone keeps it
	proposed: {
		paddingInline: space.lg,
		borderRadius: corner.control,
		borderBottomWidth: 0,
		marginBlock: space.sm,
		backgroundColor: color.raised,
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`,
	},
	text: { margin: 0, lineHeight: 1.5, overflowWrap: "anywhere" },
	row: { display: "flex", alignItems: "center", gap: space.sm, flexWrap: "wrap" },
	actions: { display: "flex", alignItems: "center", gap: space.sm, flexShrink: 0, marginInlineStart: "auto" },
	meta: { flexGrow: 1, minWidth: 0, margin: 0, fontSize: font.xs, color: color.faint, fontVariantNumeric: "tabular-nums" },
	link: { color: color.muted, textUnderlineOffset: 2, outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` } },
	readOnly: { fontSize: font.xs, color: color.faint, fontStyle: "italic" },
	error: { margin: 0, fontSize: font.sm, color: color.danger },
	textarea: { height: "auto", minHeight: 64, paddingBlock: space.sm, lineHeight: 1.5, resize: "vertical", fieldSizing: "content" },
	danger: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		paddingTop: space.lg,
		borderTopWidth: stroke.hairline,
		borderTopStyle: "solid",
		borderTopColor: color.line,
	},
})

const Heading = Html.ref("MemoryViewer.heading", "h3")
const Search = Html.ref("MemoryViewer.search", "input")

/** What an agent remembers in one scope. */
export const MemoryViewer = Html.component({
	name: "MemoryViewer",
	props: MemoryViewerProps,
	model: MemoryViewerModel,
	message: MemoryViewerMessage,
	events: MemoryViewerEvents,
	reads: { locale: localeSource },
	restore: (model) => ({ ...model, nonce: makeRequestNonce() }),
}).make({
	init: () => ({ nonce: makeRequestNonce(), seq: 0, editing: null, forgetting: null, resetting: 0, query: "" }),
	subscriptions: ($) => {
		const outcome = $.props.outcome
		return [
			MemoryViewerAgent($),
			outcome != null &&
				outcome._tag !== "Pending" &&
				outcome.request === $.model.editing?.tracking?.request &&
				Subscription.make("memory-correction-outcome", outcome.request, () =>
					Stream.make(MemoryViewerMessage.SettledCorrection({ outcome })),
				),
		]
	},
	update: {
		ClickedCorrect: ($, { entry }) => {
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
		UpdatedDraft: ($, { text }) => {
			const { editing } = $.model
			return editing === null || savingCorrection($.model) ? $.model : $.evolve({ editing: { ...editing, draft: text } })
		},
		SubmittedCorrection: ($) => {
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
		SettledCorrection: ($, { outcome }) => {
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
		ClickedCancelCorrection: ($) => {
			if (savingCorrection($.model)) return $.model
			const cancelled = $.evolve({ editing: null })
			return correctionHidden($.model, $.props)
				? cancelled.run(HtmlCommand.focus(Heading, () => Component.noop))
				: cancelled
		},
		ClickedForget: ($, { entry }) => (may($.props, "forget", entry) ? $.evolve({ forgetting: entry }) : $.model),
		ConfirmedForget: ($) => {
			const entry = $.model.forgetting
			return entry !== null && may($.props, "forget", entry)
				? $.evolve({ forgetting: null }).emit(MemoryViewerEvents.RequestedForget({ id: $.props.id, entry }))
				: $.evolve({ forgetting: null })
		},
		ClickedApprove: ($, { entry }) =>
			may($.props, "approve", entry) ? $.emit(MemoryViewerEvents.RequestedApprove({ id: $.props.id, entry })) : $.model,
		ClickedReject: ($, { entry }) =>
			may($.props, "approve", entry) ? $.emit(MemoryViewerEvents.RequestedReject({ id: $.props.id, entry })) : $.model,
		ToggledMemory: ($, { on }) => (canSwitch($.props) ? $.emit(MemoryViewerEvents.RequestedMemory({ id: $.props.id, on })) : $.model),
		ClickedReset: ($) => (canReset($.props) ? $.evolve({ resetting: 1 }) : $.model),
		ContinuedReset: ($) => ($.model.resetting === 1 && canReset($.props) ? $.evolve({ resetting: 2 }) : $.model),
		ConfirmedReset: ($) =>
			$.model.resetting === 2 && canReset($.props)
				? $.evolve({ resetting: 0 }).emit(MemoryViewerEvents.RequestedReset({ id: $.props.id }))
				: $.evolve({ resetting: 0 }),
		ClickedCancel: ($) => $.evolve({ forgetting: null, resetting: 0 }),
		UpdatedQuery: ($, { query }) => $.evolve({ query }),
		ClickedClearQuery: ($) => $.evolve({ query: "" }).run(HtmlCommand.focus(Search, () => Component.noop)),
		PickedImport: ($, { files }) =>
			files.length > 0 && $.props.can.includes("import") && idle($.props)
				? $.emit(MemoryViewerEvents.RequestedImport({ id: $.props.id, files }))
				: $.model,
	},
	view: (h, model) => {
		const p = withLocale(h, h.props)
		const where = { timeZone: p.timeZone, locale: p.locale }
		const pending = p.pending ?? null
		const saving = savingCorrection(model)
		const forgetting = model.forgetting === null ? undefined : entryOf(p, model.forgetting)
		const shown = p.entries.filter((e) => memoryMatches(e, model.query))
		const proposed = shown.filter((e) => e.state === "proposed")
		const remembered = shown.filter((e) => e.state === "remembered")
		const groups: Array<{ readonly name: string | undefined; readonly entries: Array<MemoryEntry> }> = []
		for (const e of remembered) {
			const found = groups.find((g) => g.name === e.group)
			if (found !== undefined) found.entries.push(e)
			else groups.push({ name: e.group, entries: [e] })
		}
		const busy = (action: string, entry: string) => pending?.action === action && pending.entry === entry

		const entryView = (e: MemoryEntry) => {
			const editing = model.editing?.id === e.id ? model.editing : null
			const saving = editing?.tracking?.request != null
			const refusal = editing?.tracking?.refusal
			const meta = [e.author, e.savedAt === undefined ? undefined : formatDateTime(e.savedAt, where)].filter((x) => x !== undefined)
			return h.li
				.key(e.id)
				.attrs(sx(styles.entry, e.state === "proposed" && styles.proposed))
				.children(
					editing === null
						? h.p.attrs(sx(styles.text)).children(e.text)
						: h.form
								.attrs({ "aria-label": t(h, "memory.correctThisMemory"), "aria-busy": saving ? "true" : undefined, ...sx(field.label) })
								.on("submit", MemoryViewerMessage.SubmittedCorrection())
								.children(
									h.textarea
										.key("draft")
										.attrs({
											"aria-label": t(h, "memory.whatItShouldRemember"),
											readonly: saving ? "" : undefined,
											...sx(field.input, styles.textarea),
										})
										.value(editing.draft)
										.on("input", ({ value }) => MemoryViewerMessage.UpdatedDraft({ text: value })),
									refusal != null && h.p.key("refusal").attrs({ role: "alert", ...sx(styles.error) }).children(refusal),
									h.div
										.key("actions")
										.attrs(sx(styles.row))
										.children(
											Button(h, { size: "sm", tone: "primary", type: "submit" })
												.attrs({ "aria-disabled": saving ? "true" : undefined })
												.disabled(!saving && !canSubmit(model, p))
												.children(ButtonLabel(h, saving, t(h, "memory.save"), t(h, "memory.saving"))),
											Button(h, { size: "sm", emphasis: "ghost" })
												.disabled(saving)
												.on("click", MemoryViewerMessage.ClickedCancelCorrection())
												.children(t(h, "memory.cancel")),
										),
								),
					e.error !== undefined && h.p.attrs({ role: "alert", ...sx(styles.error) }).children(e.error),
					h.div.attrs(sx(styles.row)).children(
						h.p
							.attrs(sx(styles.meta))
							.children(
								e.source !== undefined &&
									(e.source.href === undefined
										? e.source.label
										: h.a.attrs({ href: e.source.href, ...sx(styles.link) }).children(e.source.label)),
								e.source !== undefined && meta.length > 0 && " · ",
								meta.join(" · "),
							),
						e.readOnly !== undefined && h.span.attrs(sx(styles.readOnly)).children(e.readOnly),
						// the buttons wrap as one group, so Forget never drops to a line of its own
						h.span.attrs(sx(styles.actions)).children(
						e.state === "proposed" &&
							p.can.includes("approve") &&
							Button(h, { size: "sm", tone: "primary" })
								.attrs({ "aria-label": t(h, "memory.approveText", { text: e.text }) })
								.disabled(!may(p, "approve", e.id))
								.on("click", MemoryViewerMessage.ClickedApprove({ entry: e.id }))
								.children(ButtonLabel(h, busy("approve", e.id), t(h, "memory.approve"), t(h, "memory.approving"))),
						e.state === "proposed" &&
							p.can.includes("approve") &&
							Button(h, { size: "sm" })
								.attrs({ "aria-label": t(h, "memory.rejectText", { text: e.text }) })
								.disabled(!may(p, "approve", e.id))
								.on("click", MemoryViewerMessage.ClickedReject({ entry: e.id }))
								.children(t(h, "memory.reject")),
						e.state === "remembered" &&
							e.readOnly === undefined &&
							editing === null &&
							p.can.includes("correct") &&
							Button(h, { size: "sm", emphasis: "ghost" })
								.attrs({ "aria-label": t(h, "memory.correctText", { text: e.text }) })
								.disabled(!canStartCorrection(model, p, e.id))
								.on("click", MemoryViewerMessage.ClickedCorrect({ entry: e.id }))
								.children(ButtonLabel(h, busy("correct", e.id), t(h, "memory.correct"), t(h, "memory.saving"))),
						e.state === "remembered" &&
							e.readOnly === undefined &&
							p.can.includes("forget") &&
							Button(h, { size: "sm", emphasis: "ghost", tone: "danger" })
								.attrs({ "aria-label": t(h, "memory.forgetText", { text: e.text }) })
								.disabled(!may(p, "forget", e.id))
								.on("click", MemoryViewerMessage.ClickedForget({ entry: e.id }))
								.children(ButtonLabel(h, busy("forget", e.id), t(h, "memory.forget"), t(h, "memory.forgetting"))),
						),
					),
				)
		}

		const body =
			p.status === "loading"
				? SkeletonList(h, { label: t(h, "memory.loadingLabel", { label: p.label.toLowerCase() }), shape: "rows", count: 4 })
				: p.entries.length === 0
					? EmptyState(h, p.empty ?? { title: t(h, "memory.nothingRememberedYet") })
					: shown.length === 0
						? h.div.attrs(sx(styles.row)).children(
								h.p.attrs({ role: "status", ...sx(styles.sub) }).children(t(h, "memory.nothingRememberedMatchesQuery", { query: model.query.trim() })),
								Button(h, { size: "sm", emphasis: "ghost" }).on("click", MemoryViewerMessage.ClickedClearQuery()).children(t(h, "memory.clearSearch")),
							)
						: h.div.attrs(sx(styles.wrap)).children(
							proposed.length > 0 &&
								h.section
									.key("review")
									.attrs({ "aria-label": t(h, "memory.toReview"), ...sx(styles.group) })
									.children(
										h.h4.attrs(sx(styles.groupHead)).children(t(h, "memory.toReviewLength", { length: proposed.length })),
										h.ul.attrs(sx(styles.list)).children(...proposed.map(entryView)),
									),
							...groups.map((g, i) =>
								h.section
									.key(g.name ?? `group-${i}`)
									.attrs({ "aria-label": g.name ?? t(h, "memory.remembered"), ...sx(styles.group) })
									.children(
										g.name !== undefined && h.h4.attrs(sx(styles.groupHead)).children(g.name),
										h.ul.attrs(sx(styles.list)).children(...g.entries.map(entryView)),
									),
							),
						)

		return h.section.attrs({ "aria-labelledby": `memory-${p.id}-title`, ...sx(styles.wrap) }).children(
			h.header.key("head").attrs(sx(styles.head)).children(
				h.div
					.attrs(sx(styles.headText))
					.children(
						h.h3
						.ref(Heading)
						.attrs({ id: `memory-${p.id}-title`, tabindex: "-1", ...sx(styles.h) })
						.children(p.label),
						p.memory?.note !== undefined && h.p.attrs(sx(styles.sub)).children(p.memory.note),
					),
				p.memory !== undefined &&
					h.label.attrs(sx(styles.switch)).children(
						h.input
							.attrs({ type: "checkbox", role: "switch", ...sx(styles.toggle) })
							.checked(p.memory.state === "on")
							.disabled(!canSwitch(p))
							.on("change", ({ checked }) => MemoryViewerMessage.ToggledMemory({ on: checked })),
						p.memory.label ?? t(h, "memory.useMemory"),
						p.memory.state === "locked" && StatusBadge(h, { tone: "neutral", label: t(h, "memory.locked") }),
					),
			),
			p.notice !== undefined && h.div.key("notice").children(Callout(h, p.notice, p.notice.text)),
			(p.refusal ?? null) !== null && h.div.key("refusal").children(Callout(h, { tone: "danger" }, p.refusal ?? "")),
			correctionHidden(model, p) &&
				h.div.key("hidden-correction").attrs(sx(styles.row)).children(
					h.p.attrs({ role: "status", ...sx(styles.sub) }).children(
						saving ? t(h, "memory.savingCorrection") : t(h, "memory.returnToTheOriginal"),
					),
					Button(h, { size: "sm", emphasis: "ghost" })
						.disabled(saving)
						.on("click", MemoryViewerMessage.ClickedCancelCorrection())
						.children(t(h, "memory.cancelCorrection")),
				),
			(p.entries.length > 0 || p.can.includes("import")) &&
				p.status !== "loading" &&
				h.div.key("tools").attrs(sx(styles.tools)).children(
					p.entries.length > 0 &&
						h.input
							.ref(Search)
							.attrs({
								type: "search",
								placeholder: t(h, "memory.searchMemory"),
								"aria-label": t(h, "memory.searchMemory"),
								...sx(field.input, styles.search),
							})
							.value(model.query)
							.on("input", ({ value }) => MemoryViewerMessage.UpdatedQuery({ query: value }))
							.on("keydown", ({ key }) => (key === "Escape" && model.query !== "" ? MemoryViewerMessage.ClickedClearQuery() : undefined)),
					p.can.includes("import") &&
						// a label styled as a button: the native file picker, reachable by keyboard
						h.label.attrs(sx(...buttonStyle({ size: "sm", emphasis: "outline" }), styles.importLabel)).children(
							pending?.action === "import" ? t(h, "memory.importing") : t(h, "memory.importNotes"),
							h.input
								.key(`import-${p.entries.length}`)
								.attrs({ type: "file", multiple: "", accept: ".md,.txt,.json,text/markdown,text/plain,application/json", ...sx(styles.fileInput) })
								.disabled(!idle(p))
								.on("change", ({ files }) => MemoryViewerMessage.PickedImport({ files: [...files] })),
						),
				),
			h.div.key("body").children(body),
			p.can.includes("reset") &&
				(resetCount(p) ?? 1) > 0 &&
				h.div
					.key("reset")
					.attrs(sx(styles.danger))
					.children(
						h.p.attrs(sx(styles.meta)).children(p.resetText ?? t(h, "memory.resetRemovesEverythingRemembered")),
						Button(h, { size: "sm", tone: "danger", emphasis: "outline" })
							.disabled(!canReset(p))
							.on("click", MemoryViewerMessage.ClickedReset())
							.children(ButtonLabel(h, pending?.action === "reset", t(h, "memory.resetMemory"), t(h, "memory.resetting"))),
					),
			ConfirmDialog(h, {
				open: forgetting !== undefined || model.resetting > 0,
				title:
					forgetting !== undefined ? t(h, "memory.forgetThis") : (model.resetting === 1 ? t(h, "memory.resetAllMemory") : t(h, "memory.areYouSureThis")),
				description:
					forgetting !== undefined
						? `“${forgetting.text}” The agent won't use it again.`
						: model.resetting === 1
							? (p.resetText ?? "Everything remembered here is removed.")
							: resetDescription(h, p),
				confirmDisabled: forgetting === undefined && hasResetScope(p) && !canReset(p),
				confirmLabel: forgetting !== undefined ? t(h, "memory.forget") : (model.resetting === 1 ? t(h, "memory.continue") : t(h, "memory.resetMemory")),
				onCancel: MemoryViewerMessage.ClickedCancel(),
				onConfirm:
					forgetting !== undefined
						? MemoryViewerMessage.ConfirmedForget()
						: model.resetting === 1
							? MemoryViewerMessage.ContinuedReset()
							: MemoryViewerMessage.ConfirmedReset(),
			}),
		)
	},
})
