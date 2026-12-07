import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import * as Agent from "../agent/Agent.ts"
import { buttonStyle } from "../Button.ts"
import { Actor } from "../domain/Actor.ts"
import { Outcome, outcomeFor } from "../domain/Outcome.ts"
import { Avatar } from "../Glyph.ts"
import { SegmentedControl } from "../SegmentedControl.ts"
import { sx } from "../Sx.ts"
import { tint } from "../tints.stylex.ts"
import { color, corner, density, elevation, font, motion, space, stroke, weight, family } from "../tokens.stylex.ts"
import { Composer } from "../Composer.ts"
import { ConversationViewport } from "../ConversationViewport.ts"
import { Diff, diffWords } from "../Diff.ts"
import { makeRequestNonce } from "../RequestNonce.ts"
import { Thinking } from "../Stream.ts"
import { Suggest } from "../Suggest.ts"
import { Conversation, ConversationMessage } from "../Conversation.ts"
import { iconStroke } from "../IconStroke.ts"
import { only } from "../Emit.ts"
import { localeSource } from "../Locale.ts"
import { ProposedChange } from "../domain/Proposal.ts"

// Assistant Panel: a side chat docked beside any work surface (a workflow, a table, a document). In
// Ask it answers; in Build it proposes changes to the surface: each change shows as a diff or a
// suggested value, names what it targets (a link back to that step or record), and has Accept and
// Undo, with Accept all for the set. The panel never writes. Sending, stopping, accepting, undoing
// and following a target are requests; each Accept, Undo and Accept all carries a request id, shows
// "Applying…" at once, and settles from `outcomes`: accepted (the change's new status comes back in
// `changes`) or refused with a reason shown under the change.
//
//   AssistantPanel(h, { key: "assistant", props: { agent, mode, messages, changes, outcomes, running },
//     onEmit: { RequestedMode, Sent, RequestedStop, RequestedAccept, RequestedUndo, RequestedAcceptAll, RequestedOpenTarget } })

export const AssistantMode = /* @__PURE__ */ Schema.Literals(["ask", "build"])
export type AssistantMode = typeof AssistantMode.Type

export { ChangeTarget } from "../domain/Proposal.ts"

export { ProposedChange } from "../domain/Proposal.ts"

export const AssistantPanelProps = /* @__PURE__ */ Schema.Struct({
	agentId: Schema.optional(Schema.String),
	/** the assistant */
	agent: Actor,
	/** the panel's heading; the agent's name when left out */
	title: Schema.optional(Schema.String),
	/** what it works on, under the heading: "New lead intake" */
	context: Schema.optional(Schema.String),
	mode: AssistantMode,
	messages: Schema.Array(ConversationMessage),
	/** the reader's id: their messages are bubbles */
	me: Schema.optional(Schema.String),
	changes: Schema.Array(ProposedChange),
	/** the app's answers to Accept, Undo and Accept all, by request id */
	outcomes: Schema.optional(Schema.Array(Outcome)),
	/** the assistant is working: "Thinking…" under the thread, and Stop in the composer */
	running: Schema.optional(Schema.Boolean),
	/** why the reader can't write to it now, or null */
	disabledReason: Schema.optional(Schema.NullOr(Schema.String)),
	placeholder: Schema.optional(Schema.String),
	/** who "@" offers in the composer */
	mentionables: Schema.optional(Schema.Array(Actor)),
	/** "apply" when the reader may accept and undo changes */
	can: Schema.optional(Schema.Array(Schema.Literal("apply"))),
})
export type AssistantPanelProps = typeof AssistantPanelProps.Type

const Pending = /* @__PURE__ */ Schema.Struct({ request: Schema.String, change: Schema.NullOr(Schema.String), action: Schema.Literals(["accept", "undo", "dismiss", "all"]) })

const AssistantPanelModel = /* @__PURE__ */ Schema.Struct({
	nonce: Schema.String,
	sequence: Schema.Number,
	requests: Schema.Array(Pending),
})
type AssistantPanelModel = typeof AssistantPanelModel.Type

const AssistantPanelMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	PickedMode: { mode: Schema.String },
	SentComposer: { text: Schema.String, mentions: Schema.Array(Actor) },
	RequestedStopComposer: {},
	ClickedAccept: { change: Schema.String },
	ClickedUndo: { change: Schema.String },
	ClickedDismiss: { change: Schema.String },
	ClickedAcceptAll: {},
	ClickedTarget: { change: Schema.String },
})

export const AssistantPanelEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	RequestedMode: { mode: AssistantMode },
	RequestedSend: { text: Schema.String, mode: AssistantMode, mentions: Schema.Array(Actor) },
	RequestedStop: {},
	RequestedAccept: { change: Schema.String, request: Schema.String },
	RequestedUndo: { change: Schema.String, request: Schema.String },
	/** turn a proposed change down: it won't be applied */
	RequestedDismiss: { change: Schema.String, request: Schema.String },
	RequestedAcceptAll: { changes: Schema.Array(Schema.String), request: Schema.String },
	/** follow a change's link to what it targets */
	RequestedOpenTarget: { change: Schema.String, target: Schema.String },
})

/** One line on each side: a field's value, shown inline rather than as a file diff. */
export const isValueChange = (before: string, after: string) => !before.trimEnd().includes("\n") && !after.trimEnd().includes("\n")
const canApply = (props: AssistantPanelProps) => props.can === undefined || props.can.includes("apply")
const proposed = (props: AssistantPanelProps) => props.changes.filter((c) => c.status === "proposed")
/** Requests the app hasn't answered yet. */
const inFlight = (model: AssistantPanelModel, props: AssistantPanelProps) =>
	model.requests.filter((r) => {
		const outcome = outcomeFor(props.outcomes, r.request)
		return outcome === undefined || outcome._tag === "Pending"
	})
const busyWith = (model: AssistantPanelModel, props: AssistantPanelProps, change: string) =>
	inFlight(model, props).some((r) => r.change === change || (r.action === "all" && proposed(props).some((c) => c.id === change)))
/** The latest refusal for a change (or for Accept all), while it's the newest request about it. */
const refusalFor = (model: AssistantPanelModel, props: AssistantPanelProps, change: string | null) => {
	const latest = [...model.requests].reverse().find((r) => r.change === change)
	const outcome = latest === undefined ? undefined : outcomeFor(props.outcomes, latest.request)
	return outcome?._tag === "Refused" ? outcome.reason : null
}

const AssistantPanelAgent = Agent.contract({
	component: "AssistantPanel",
	message: AssistantPanelMessage,
	id: (props: AssistantPanelProps) => props.agentId ?? `assistant:${props.agent.id}`,
	label: (_model: AssistantPanelModel, props) => props.title ?? props.agent.name,
	snapshot: {
		schema: Schema.Struct({
			mode: Schema.String,
			changes: Schema.Array(Schema.Struct({ id: Schema.String, title: Schema.String, target: Schema.String, status: Schema.String })),
		}),
		from: (_model, props) => ({
			mode: props.mode,
			changes: props.changes.map((c) => ({ id: c.id, title: c.title, target: c.target.label, status: c.status })),
		}),
	},
	choices: (_model, props) => props.changes.map((c) => ({ value: c.id, label: c.title })),
	actions: {
		ClickedAccept: {
			description: "Accept one proposed change, by id",
			consequential: true,
			enabled: (_model, props) => canApply(props) && proposed(props).length > 0,
			check: (_model, props, m: { readonly change: string }) =>
				proposed(props).some((c) => c.id === m.change) ? undefined : `${m.change} isn't a proposed change.`,
		},
		ClickedUndo: {
			description: "Undo an accepted change, by id",
			consequential: true,
			enabled: (_model, props) => canApply(props) && props.changes.some((c) => c.status === "accepted"),
			check: (_model, props, m: { readonly change: string }) =>
				props.changes.some((c) => c.id === m.change && c.status === "accepted") ? undefined : `${m.change} isn't an accepted change.`,
		},
		ClickedAcceptAll: {
			description: "Accept every proposed change",
			consequential: true,
			enabled: (_model, props) => canApply(props) && proposed(props).length > 1,
		},
	},
})

const styles = stylex.create({
	panel: {
		boxSizing: "border-box",
		display: "flex",
		flexDirection: "column",
		minWidth: 0,
		height: "100%",
		minHeight: 0,
		backgroundColor: color.panel,
	},
	header: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		minHeight: density.header,
		paddingInline: space.lg,
		borderBottomWidth: stroke.hairline,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
	},
	headings: { display: "flex", flexDirection: "column", flexGrow: 1, minWidth: 0, lineHeight: 1.3 },
	title: { margin: 0, fontSize: font.base, fontWeight: weight.semibold, color: color.fg, letterSpacing: "-0.01em" },
	context: { fontSize: font.xs, color: color.faint, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	scroll: { display: "grid", gridTemplateRows: "minmax(0, 1fr)", flexGrow: 1, minHeight: 0 },
	inner: { display: "flex", flexDirection: "column", gap: space.xl, padding: space.lg },
	empty: { display: "flex", flexDirection: "column", alignItems: "flex-start", gap: space.sm, paddingBlock: space.lg, color: color.muted, fontSize: font.sm, lineHeight: 1.55 },
	emptyTitle: { margin: 0, fontSize: font.base, fontWeight: weight.semibold, color: color.fg },
	changes: { display: "flex", flexDirection: "column", gap: space.sm },
	changesHead: { display: "flex", alignItems: "center", gap: space.sm, minHeight: 28 },
	changesTitle: { margin: 0, flexGrow: 1, fontSize: font.sm, fontWeight: weight.semibold, color: color.fg },
	count: { color: color.faint, fontWeight: weight.medium, fontVariantNumeric: "tabular-nums" },
	list: { display: "flex", flexDirection: "column", gap: space.sm, margin: 0, padding: 0, listStyle: "none" },
	change: {
		display: "flex",
		flexDirection: "column",
		gap: space.sm,
		minWidth: 0,
		padding: space.md,
		borderRadius: corner.card,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
		boxShadow: elevation.card,
		transitionProperty: "opacity, border-color",
		transitionDuration: motion.base,
	},
	settled: { boxShadow: "none", backgroundColor: color.raised },
	undone: { opacity: 0.65 },
	changeHead: { display: "flex", alignItems: "flex-start", gap: space.sm, minWidth: 0 },
	changeTitle: { flexGrow: 1, minWidth: 0, margin: 0, fontSize: font.sm, fontWeight: weight.semibold, lineHeight: 1.4, color: color.fg },
	state: { flexShrink: 0, fontSize: font.xs, fontWeight: weight.medium, color: color.faint, lineHeight: "20px" },
	applied: { color: color.success },
	// the link to what the change targets: quiet until hovered
	target: {
		display: "inline-flex",
		alignItems: "center",
		gap: space.xs,
		width: "fit-content",
		maxWidth: "100%",
		marginBlockStart: -2,
		padding: 0,
		borderWidth: 0,
		backgroundColor: "transparent",
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		fontFamily: "inherit",
		fontSize: font.xs,
		textDecoration: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } },
		textUnderlineOffset: 2,
		cursor: "pointer",
		borderRadius: corner.tag,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	targetText: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	body: { minWidth: 0, fontSize: font.sm },
	actions: { display: "flex", alignItems: "center", justifyContent: "flex-end", gap: space.sm },
	refusal: { margin: 0, fontSize: font.xs, color: color.danger },
	// a value change: the old value struck through on a red tint, the new one on a green tint
	values: { display: "grid", gap: 2, minWidth: 0 },
	line: {
		display: "grid",
		gridTemplateColumns: "14px minmax(0, 1fr)",
		alignItems: "baseline",
		columnGap: space.xs,
		paddingBlock: 3,
		paddingInline: space.sm,
		borderRadius: corner.tag,
		fontSize: font.sm,
		lineHeight: 1.5,
		overflowWrap: "anywhere",
	},
	mono: { fontFamily: family.mono, fontSize: font.xs },
	removedLine: { backgroundColor: tint.dangerWash, color: color.muted },
	addedLine: { backgroundColor: tint.successWash, color: color.fg },
	sign: { fontFamily: family.mono, fontSize: font.xs, userSelect: "none" },
	minus: { color: color.danger },
	plus: { color: color.success },
	del: { textDecorationLine: "line-through", textDecorationColor: `color-mix(in srgb, ${color.danger} 70%, transparent)` },
	ins: { textDecorationLine: "none" },
	delWord: { borderRadius: `calc(${corner.tag} - 3px)`, backgroundColor: tint.dangerStrong, color: color.danger },
	insWord: { borderRadius: `calc(${corner.tag} - 3px)`, backgroundColor: tint.successStrong, color: `color-mix(in srgb, ${color.success} 70%, ${color.fg})` },
	valueRow: { display: "flex", flexWrap: "wrap", alignItems: "baseline", gap: space.sm, fontSize: font.sm },
	field: { color: color.faint },
	value: { fontWeight: weight.medium, color: color.fg },
	reason: { flexBasis: "100%", margin: 0, color: color.muted, fontSize: font.xs },
	composer: { padding: space.md, paddingBlockStart: 0 },
})

/**
 * A one-line value's change: the old value struck through, the new one under it. Where only some
 * words changed, those words carry the tint, so a small edit reads at a glance.
 */
const ValueChange = <M>(h: Html.H<M>, before: string, after: string, code: boolean) => {
	const words = diffWords(before.trimEnd(), after.trimEnd())
	const partial = words.some((w) => w.op === "equal" && w.value.trim() !== "")
	const side = (keep: "delete" | "insert") =>
		words.filter((w) => w.op === "equal" || w.op === keep).map((w, i) =>
			w.op === "equal" || !partial ? w.value : h.span.key(String(i)).attrs(sx(keep === "delete" ? styles.delWord : styles.insWord)).children(w.value))
	return h.div.attrs({ role: "group", "aria-label": `Change from ${before.trim()} to ${after.trim()}`, ...sx(styles.values) }).children(
		h.div.attrs(sx(styles.line, styles.removedLine, code && styles.mono)).children(
			h.span.attrs({ "aria-hidden": "true", ...sx(styles.sign, styles.minus) }).children("−"),
			h.del.attrs(sx(styles.del)).children(...side("delete")),
		),
		h.div.attrs(sx(styles.line, styles.addedLine, code && styles.mono)).children(
			h.span.attrs({ "aria-hidden": "true", ...sx(styles.sign, styles.plus) }).children("+"),
			h.ins.attrs(sx(styles.ins)).children(...side("insert")),
		),
	)
}

const LinkIcon = <M>(h: Html.H<M>) =>
	h.svg.attrs({ width: "12", height: "12", viewBox: "0 0 12 12", fill: "none", "aria-hidden": "true" })
		.children(h.path.attrs({ d: "M4.5 2.5h5v5M9.5 2.5 3 9", stroke: "currentColor", "stroke-width": "1.3", "stroke-linecap": "round", "stroke-linejoin": "round", ...sx(iconStroke.w130) }))

export const AssistantPanel = /* @__PURE__ */ Html.component({
	name: "AssistantPanel",
	props: AssistantPanelProps,
	model: AssistantPanelModel,
	message: AssistantPanelMessage,
	events: AssistantPanelEvents,
	reads: { locale: localeSource },
	restore: (model) => ({ ...model, nonce: makeRequestNonce(), requests: [] }),
}).make({
	init: () => ({ nonce: makeRequestNonce(), sequence: 0, requests: [] }),
	subscriptions: ($) => [AssistantPanelAgent($)],
	update: ($, message) => {
		const { model, props } = $
		const request = `${model.nonce}.${model.sequence}`
		const track = (change: string | null, action: "accept" | "undo" | "dismiss" | "all") =>
			$.evolve({ sequence: model.sequence + 1, requests: (rs) => [...rs.slice(-30), { request, change, action }] })
		switch (message._tag) {
			case "PickedMode":
				return Schema.is(AssistantMode)(message.mode) && message.mode !== props.mode
					? $.emit(AssistantPanelEvents.RequestedMode({ mode: message.mode }))
					: model
			case "SentComposer":
				return $.emit(AssistantPanelEvents.RequestedSend({ text: message.text, mode: props.mode, mentions: message.mentions }))
			case "RequestedStopComposer":
				return props.running === true ? $.emit(AssistantPanelEvents.RequestedStop()) : model
			case "ClickedAccept":
				return !canApply(props) || busyWith(model, props, message.change) || !proposed(props).some((c) => c.id === message.change)
					? model
					: track(message.change, "accept").emit(AssistantPanelEvents.RequestedAccept({ change: message.change, request }))
			case "ClickedUndo":
				return !canApply(props) || busyWith(model, props, message.change) || !props.changes.some((c) => c.id === message.change && c.status === "accepted")
					? model
					: track(message.change, "undo").emit(AssistantPanelEvents.RequestedUndo({ change: message.change, request }))
			case "ClickedDismiss":
				return !canApply(props) || busyWith(model, props, message.change) || !proposed(props).some((c) => c.id === message.change)
					? model
					: track(message.change, "dismiss").emit(AssistantPanelEvents.RequestedDismiss({ change: message.change, request }))
			case "ClickedAcceptAll": {
				const open = proposed(props).filter((c) => !busyWith(model, props, c.id))
				return !canApply(props) || open.length === 0
					? model
					: track(null, "all").emit(AssistantPanelEvents.RequestedAcceptAll({ changes: open.map((c) => c.id), request }))
			}
			case "ClickedTarget": {
				const change = props.changes.find((c) => c.id === message.change)
				return change === undefined ? model : $.emit(AssistantPanelEvents.RequestedOpenTarget({ change: change.id, target: change.target.id }))
			}
		}
	},
	view: (h, model) => {
		const props = h.props
		const open = proposed(props)
		const allowed = canApply(props)
		const allBusy = inFlight(model, props).some((r) => r.action === "all")
		const allRefusal = refusalFor(model, props, null)
		const changeView = (change: ProposedChange) => {
			const busy = busyWith(model, props, change.id)
			const dismissing = busy && inFlight(model, props).some((r) => r.change === change.id && r.action === "dismiss")
			const refusal = refusalFor(model, props, change.id)
			const status = change.status
			return h.li.key(change.id)
				.attrs({ "aria-label": change.title, ...sx(styles.change, status !== "proposed" && styles.settled, (status === "undone" || status === "dismissed") && styles.undone) })
				.children(
					h.div.attrs(sx(styles.changeHead)).children(
						h.h4.attrs(sx(styles.changeTitle)).children(change.title),
						h.span.attrs({ role: "status", ...sx(styles.state, status === "accepted" && !busy && styles.applied) }).children(
							dismissing ? "Dismissing…" : busy ? "Applying…" : status === "accepted" ? "Applied" : status === "undone" ? "Undone" : status === "dismissed" ? "Dismissed" : "",
						),
					),
					h.button.attrs({ type: "button", title: `Go to ${change.target.label}`, ...sx(styles.target) })
						.on("click", AssistantPanelMessage.ClickedTarget({ change: change.id }))
						.children(LinkIcon(h), h.span.attrs(sx(styles.targetText)).children(change.target.label)),
					h.div.attrs(sx(styles.body)).children(
						change.change._tag === "Diff"
							? isValueChange(change.change.before, change.change.after)
								? ValueChange(h, change.change.before, change.change.after, change.change.kind === "code")
								: Diff(h, { key: change.id, props: {
									id: change.id,
									before: change.change.before,
									after: change.change.after,
									kind: change.change.kind ?? "text",
									context: 1,
									stale: status !== "proposed",
								} })
							: allowed
								// the chip's ✕ turns the suggestion down, as Dismiss would; ? shows the reason
								? Suggest(h, { key: change.id, props: {
									id: change.id,
									field: change.change.field,
									value: change.change.value,
									status: status === "accepted" ? "accepted" : status === "undone" ? "undone" : status === "dismissed" ? "dismissed" : "pending",
									can: [],
									...(change.change.reason === undefined ? {} : { reason: change.change.reason }),
									...(refusal === null ? {} : { notice: refusal }),
									source: props.agent.name,
								}, onEmit: only({
									RequestedDismiss: () => AssistantPanelMessage.ClickedDismiss({ change: change.id }),
								}) })
								// someone who can't apply changes reads the proposal, with nothing to press
								: h.div.attrs(sx(styles.valueRow)).children(
									h.span.attrs(sx(styles.field)).children(change.change.field),
									h.span.attrs(sx(styles.value)).children(change.change.value.label),
									change.change.reason !== undefined && h.p.attrs(sx(styles.reason)).children(change.change.reason),
								),
					),
					refusal !== null && h.p.attrs({ role: "alert", ...sx(styles.refusal) }).children(refusal),
					allowed && status !== "undone" && status !== "dismissed" && h.div.attrs(sx(styles.actions)).children(
						status === "accepted"
							? h.button.key("undo").attrs({ type: "button", "aria-disabled": busy ? "true" : undefined, ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) })
								.on("click", AssistantPanelMessage.ClickedUndo({ change: change.id })).children("Undo")
							: h.button.key("accept").attrs({ type: "button", "aria-disabled": busy ? "true" : undefined, ...sx(...buttonStyle({ size: "sm", emphasis: "outline" })) })
								.on("click", AssistantPanelMessage.ClickedAccept({ change: change.id })).children(busy ? "Applying…" : "Accept"),
					),
				)
		}
		return h.section.attrs({ "aria-label": props.title ?? props.agent.name, ...sx(styles.panel) }).children(
			h.header.attrs(sx(styles.header)).children(
				Avatar(h, { id: props.agent.id, name: props.agent.name, agent: true }, 28),
				h.div.attrs(sx(styles.headings)).children(
					h.h2.attrs(sx(styles.title)).children(props.title ?? props.agent.name),
					props.context !== undefined && h.span.attrs(sx(styles.context)).children(props.context),
				),
				SegmentedControl(h, {
					key: "mode",
					label: "Assistant mode",
					size: "sm",
					value: props.mode,
					options: [{ value: "ask", label: "Ask" }, { value: "build", label: "Build" }],
					onChange: (mode) => AssistantPanelMessage.PickedMode({ mode }),
				}),
			),
			h.div.attrs(sx(styles.scroll)).children(ConversationViewport(h, {
				key: "assistant",
				props: { label: `${props.agent.name} conversation` },
				slots: {
					content: h.div.attrs(sx(styles.inner)).children(
						props.messages.length === 0 && !props.running && h.div.attrs(sx(styles.empty)).children(
							h.p.attrs(sx(styles.emptyTitle)).children(props.mode === "build" ? "What should change?" : "Ask about this page"),
							props.mode === "build"
								? "Describe the change. Each proposal shows here as a diff to accept or undo."
								: "Answers use what’s on this page. Switch to Build to have changes proposed.",
						),
						props.messages.length > 0 && Conversation(h, {
							messages: props.messages,
							label: `${props.agent.name} conversation`,
							...(props.me === undefined ? {} : { me: props.me }),
							...(props.running === true ? { pending: { actor: props.agent, children: [Thinking(h)] } } : {}),
						}),
						props.messages.length === 0 && props.running === true && Thinking(h),
						props.changes.length > 0 && h.section.key("changes").attrs({ "aria-label": "Proposed changes", ...sx(styles.changes) }).children(
							h.div.attrs(sx(styles.changesHead)).children(
								h.h3.attrs(sx(styles.changesTitle)).children("Proposed changes ", h.span.attrs(sx(styles.count)).children(`${open.length} of ${props.changes.length} open`)),
								allowed && open.length > 1 && h.button
									.attrs({ type: "button", "aria-disabled": allBusy ? "true" : undefined, ...sx(...buttonStyle({ size: "sm", tone: "primary" })) })
									.on("click", AssistantPanelMessage.ClickedAcceptAll())
									.children(allBusy ? "Applying…" : "Accept all"),
							),
							allRefusal !== null && h.p.attrs({ role: "alert", ...sx(styles.refusal) }).children(allRefusal),
							h.ol.attrs(sx(styles.list)).children(...props.changes.map(changeView)),
						),
					),
				},
			})),
			h.div.attrs(sx(styles.composer)).children(Composer(h, {
				key: "composer",
				props: {
					label: `Message ${props.agent.name}`,
					placeholder: props.placeholder ?? (props.mode === "build" ? "Describe a change…" : `Ask ${props.agent.name}…`),
					running: props.running === true,
					busy: props.running === true,
					hints: false,
					...(props.disabledReason === undefined ? {} : { disabledReason: props.disabledReason }),
					...(props.mentionables === undefined ? {} : { mentionables: props.mentionables }),
				},
				onEmit: only({
					RequestedSend: ({ text, mentions }) => AssistantPanelMessage.SentComposer({ text, mentions: mentions ?? [] }),
					RequestedStop: () => AssistantPanelMessage.RequestedStopComposer(),
				}),
			})),
		)
	},
})
