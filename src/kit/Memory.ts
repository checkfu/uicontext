import { Component, Subscription, UiSchema } from "@effect/ui"
import { Html, HtmlCommand } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema, Stream } from "effect"
import * as Agent from "../agent/Agent.ts"
import { Button } from "../Button.ts"
import { field } from "../Controls.ts"
import { sx } from "../Sx.ts"
import { color, font, motion, radius, shadow, space } from "../tokens.stylex.ts"
import { makeRequestNonce } from "./RequestNonce.ts"
import { Empty, Skeleton } from "./States.ts"
import { ConfirmDialog, formatDateTime, Notice, NoticeView, StatusBadge } from "./Status.ts"

// K-MEMORY: what an agent remembers in one scope. Each entry says what it is, where it came from and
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

export const MemoryAction = Schema.Literals(["correct", "forget", "approve", "reset"])
export type MemoryAction = typeof MemoryAction.Type

export const MemoryCorrectionOutcome = Schema.Struct({
	request: Schema.String,
	/** Null acknowledges the correction. A message refuses it and keeps the draft. */
	refused: Schema.NullOr(Schema.String),
})
export type MemoryCorrectionOutcome = typeof MemoryCorrectionOutcome.Type

export const MemoryResetScope = Schema.Struct({
	/** The authoritative number of remembered entries affected by reset, across pages. */
	count: Schema.optional(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))),
	/** What the last confirmation says will be removed, for the person and the agent. */
	description: Schema.optional(Schema.NonEmptyString),
})
export type MemoryResetScope = typeof MemoryResetScope.Type

export const MemoryViewerProps = Schema.Struct({
	id: Schema.String,
	label: Schema.String,
	entries: Schema.Array(MemoryEntry),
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
	empty: Schema.optional(Schema.Struct({ title: Schema.String, hint: Schema.optionalKey(Schema.String) })),
	can: Schema.Array(MemoryAction),
	/** what reset removes: "Everything the agent remembers about you, here and in the app." */
	resetText: Schema.optional(Schema.String),
	/** The final confirmation scope when the displayed entries do not describe the whole reset. */
	resetScope: Schema.optional(MemoryResetScope),
	/** Pass null to opt in before editing, then answer each RequestedCorrect using its request. */
	correctionOutcome: Schema.optional(Schema.NullOr(MemoryCorrectionOutcome)),
	timeZone: Schema.String,
	locale: Schema.optional(Schema.String),
	pending: Schema.optional(Schema.NullOr(Schema.Struct({ action: Schema.String, entry: Schema.optional(Schema.String) }))),
	refusal: Schema.optional(Schema.NullOr(Schema.String)),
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
})
type MemoryViewerModel = typeof MemoryViewerModel.Type

const MemoryViewerMessage = UiSchema.TaggedEnum({
	ClickedCorrect: { entry: Schema.String },
	UpdatedDraft: { text: Schema.String },
	SubmittedCorrection: {},
	SettledCorrection: { outcome: MemoryCorrectionOutcome },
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
})

export const MemoryViewerEvents = UiSchema.TaggedEnum({
	RequestedCorrect: {
		id: Schema.String,
		entry: Schema.String,
		text: Schema.String,
		request: Schema.optionalKey(Schema.String),
		baseRevision: Schema.optionalKey(Schema.String),
	},
	RequestedForget: { id: Schema.String, entry: Schema.String },
	RequestedApprove: { id: Schema.String, entry: Schema.String },
	RequestedReject: { id: Schema.String, entry: Schema.String },
	RequestedMemory: { id: Schema.String, on: Schema.Boolean },
	RequestedReset: { id: Schema.String },
})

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

const resetDescription = (p: MemoryViewerProps) => {
	if (p.resetScope?.description !== undefined) return p.resetScope.description
	const count = resetCount(p) ?? 0
	return `All ${count} remembered ${count === 1 ? "entry is" : "entries are"} removed for good.`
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
		margin: 0,
		borderRadius: radius.full,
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
			left: 2,
			width: 14,
			height: 14,
			borderRadius: radius.full,
			backgroundColor: color.panel,
			boxShadow: shadow.sm,
			transitionProperty: "translate",
			transitionDuration: motion.fast,
			transitionTimingFunction: motion.ease,
		},
		":checked::before": { translate: "14px 0" },
	},
	group: { display: "flex", flexDirection: "column", gap: 0, margin: 0 },
	groupHead: {
		margin: 0,
		paddingBottom: space.sm,
		borderBottomWidth: 1,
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
		borderBottomWidth: 1,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
	},
	// a suggested memory waits in a well until someone keeps it
	proposed: {
		paddingInline: space.lg,
		borderRadius: radius.md,
		borderBottomWidth: 0,
		marginBlock: space.sm,
		backgroundColor: color.raised,
		boxShadow: `inset 0 0 0 1px ${color.line}`,
	},
	text: { margin: 0, lineHeight: 1.5, overflowWrap: "anywhere" },
	row: { display: "flex", alignItems: "center", gap: space.sm, flexWrap: "wrap" },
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
		borderTopWidth: 1,
		borderTopStyle: "solid",
		borderTopColor: color.line,
	},
})

const Heading = Html.ref("MemoryViewer.heading", "h3")

/** What an agent remembers in one scope. */
export const MemoryViewer = Html.component({
	name: "MemoryViewer",
	props: MemoryViewerProps,
	model: MemoryViewerModel,
	message: MemoryViewerMessage,
	events: MemoryViewerEvents,
	restore: (model) => ({ ...model, nonce: makeRequestNonce() }),
}).make({
	init: () => ({ nonce: makeRequestNonce(), seq: 0, editing: null, forgetting: null, resetting: 0 }),
	subscriptions: ($) => {
		const outcome = $.props.correctionOutcome
		return [
			MemoryViewerAgent($),
			outcome != null &&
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
				editing: $.props.correctionOutcome === undefined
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
			if (editing === null || tracking === undefined || tracking.request !== outcome.request) return $.model
			return $.evolve({
				editing: outcome.refused === null
					? null
					: { ...editing, tracking: { ...tracking, request: null, refusal: outcome.refused } },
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
	},
	view: (h, model) => {
		const p = h.props
		const where = { timeZone: p.timeZone, locale: p.locale }
		const pending = p.pending ?? null
		const saving = savingCorrection(model)
		const forgetting = model.forgetting === null ? undefined : entryOf(p, model.forgetting)
		const proposed = p.entries.filter((e) => e.state === "proposed")
		const remembered = p.entries.filter((e) => e.state === "remembered")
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
								.attrs({ "aria-label": "Correct this memory", "aria-busy": saving ? "true" : undefined, ...sx(field.label) })
								.on("submit", MemoryViewerMessage.SubmittedCorrection())
								.children(
									h.textarea
										.key("draft")
										.attrs({
											"aria-label": "What it should remember",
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
												.children(saving ? "Saving…" : "Save"),
											Button(h, { size: "sm", emphasis: "ghost" })
												.disabled(saving)
												.on("click", MemoryViewerMessage.ClickedCancelCorrection())
												.children("Cancel"),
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
						e.state === "proposed" &&
							p.can.includes("approve") &&
							Button(h, { size: "sm", tone: "primary" })
								.attrs({ "aria-label": `Approve: ${e.text}` })
								.disabled(!may(p, "approve", e.id))
								.on("click", MemoryViewerMessage.ClickedApprove({ entry: e.id }))
								.children(busy("approve", e.id) ? "Approving…" : "Approve"),
						e.state === "proposed" &&
							p.can.includes("approve") &&
							Button(h, { size: "sm" })
								.attrs({ "aria-label": `Reject: ${e.text}` })
								.disabled(!may(p, "approve", e.id))
								.on("click", MemoryViewerMessage.ClickedReject({ entry: e.id }))
								.children("Reject"),
						e.state === "remembered" &&
							e.readOnly === undefined &&
							editing === null &&
							p.can.includes("correct") &&
							Button(h, { size: "sm", emphasis: "ghost" })
								.attrs({ "aria-label": `Correct: ${e.text}` })
								.disabled(!canStartCorrection(model, p, e.id))
								.on("click", MemoryViewerMessage.ClickedCorrect({ entry: e.id }))
								.children(busy("correct", e.id) ? "Saving…" : "Correct"),
						e.state === "remembered" &&
							e.readOnly === undefined &&
							p.can.includes("forget") &&
							Button(h, { size: "sm", emphasis: "ghost", tone: "danger" })
								.attrs({ "aria-label": `Forget: ${e.text}` })
								.disabled(!may(p, "forget", e.id))
								.on("click", MemoryViewerMessage.ClickedForget({ entry: e.id }))
								.children(busy("forget", e.id) ? "Forgetting…" : "Forget"),
					),
				)
		}

		const body =
			p.status === "loading"
				? Skeleton(h, { label: `Loading ${p.label.toLowerCase()}`, shape: "rows", count: 4 })
				: p.entries.length === 0
					? Empty(h, p.empty ?? { title: "Nothing remembered yet" })
					: h.div.attrs(sx(styles.wrap)).children(
							proposed.length > 0 &&
								h.section
									.key("review")
									.attrs({ "aria-label": "To review", ...sx(styles.group) })
									.children(
										h.h4.attrs(sx(styles.groupHead)).children(`To review (${proposed.length})`),
										h.ul.attrs(sx(styles.list)).children(...proposed.map(entryView)),
									),
							...groups.map((g, i) =>
								h.section
									.key(g.name ?? `group-${i}`)
									.attrs({ "aria-label": g.name ?? "Remembered", ...sx(styles.group) })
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
						p.memory.label ?? "Use memory",
						p.memory.state === "locked" && StatusBadge(h, { tone: "neutral", label: "Locked" }),
					),
			),
			p.notice !== undefined && h.div.key("notice").children(NoticeView(h, p.notice)),
			(p.refusal ?? null) !== null && h.div.key("refusal").children(NoticeView(h, { tone: "danger", text: p.refusal ?? "" })),
			correctionHidden(model, p) &&
				h.div.key("hidden-correction").attrs(sx(styles.row)).children(
					h.p.attrs({ role: "status", ...sx(styles.sub) }).children(
						saving ? "Saving correction…" : "Return to the original entry to continue editing your draft.",
					),
					Button(h, { size: "sm", emphasis: "ghost" })
						.disabled(saving)
						.on("click", MemoryViewerMessage.ClickedCancelCorrection())
						.children("Cancel correction"),
				),
			h.div.key("body").children(body),
			p.can.includes("reset") &&
				(resetCount(p) ?? 1) > 0 &&
				h.div
					.key("reset")
					.attrs(sx(styles.danger))
					.children(
						h.p.attrs(sx(styles.meta)).children(p.resetText ?? "Reset removes everything remembered here."),
						Button(h, { size: "sm", tone: "danger", emphasis: "outline" })
							.disabled(!canReset(p))
							.on("click", MemoryViewerMessage.ClickedReset())
							.children(pending?.action === "reset" ? "Resetting…" : "Reset memory"),
					),
			ConfirmDialog(h, {
				open: forgetting !== undefined || model.resetting > 0,
				title:
					forgetting !== undefined
						? "Forget this?"
						: model.resetting === 1
							? "Reset all memory?"
							: "Are you sure? This can't be undone.",
				description:
					forgetting !== undefined
						? `“${forgetting.text}” The agent won't use it again.`
						: model.resetting === 1
							? (p.resetText ?? "Everything remembered here is removed.")
							: resetDescription(p),
				confirmDisabled: forgetting === undefined && hasResetScope(p) && !canReset(p),
				confirmLabel: forgetting !== undefined ? "Forget" : model.resetting === 1 ? "Continue" : "Reset memory",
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
