import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import * as Agent from "../agent/Agent.ts"
import { buttonStyle } from "../Button.ts"
import { Glyph, GlyphView } from "../Glyph.ts"
import { Popover, PopoverTrigger } from "../Popover.ts"
import { sx } from "../Sx.ts"
import { color, font, motion, radius, shadow, space } from "../tokens.stylex.ts"
import { AiMark } from "./Attribution.ts"

// K-SUGGEST: a value an AI proposes, beside the property it would set, for a person to accept or
// dismiss, with "why" (the model's reason). A value that was applied automatically shows a badge
// and an undo, so a person can tell it from a choice someone made. As a card (`layout: "card"`) it
// holds a longer proposal: an offer to do something, or a change shown in its `detail` slot (a diff).
//
// The app owns the suggestion's status: accepting or dismissing is a request (`RequestedAccept`,
// `RequestedDismiss`), and the chip shows "Accepting…" until the status changes or the app reports a
// `notice` (the rejection, as a sentence). A disposed suggestion never reopens, so agents must name
// the suggestion and the value they accept, and a person confirms.

export const SuggestStatus = Schema.Literals([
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

export const SuggestValue = Schema.Struct({
	value: Schema.String,
	label: Schema.String,
	glyph: Schema.optional(Glyph),
})
export type SuggestValue = typeof SuggestValue.Type

export const SuggestProps = Schema.Struct({
	/** this suggestion's id for agents, unique on the page; `suggestion:<id>` when left out */
	agentId: Schema.optional(Schema.String),
	id: Schema.String,
	/** the property it would set: "Assignee" */
	field: Schema.String,
	value: SuggestValue,
	/** other values the model considered, offered after the main one */
	alternatives: Schema.optional(Schema.Array(SuggestValue)),
	status: SuggestStatus,
	/** the model's reason; leave out until loaded (the chip reports `OpenedWhy`) */
	reason: Schema.optional(Schema.String),
	reasonLoading: Schema.optional(Schema.Boolean),
	/** what made it: "Triage Intelligence" */
	source: Schema.optional(Schema.String),
	/** false hides accept (a viewer, or the agent that made it) */
	canAccept: Schema.optional(Schema.Boolean),
	acceptLabel: Schema.optional(Schema.String),
	dismissLabel: Schema.optional(Schema.String),
	/** an undone suggestion may be applied again: the button's label ("Apply again"); it asks with `RequestedAccept` */
	reapply: Schema.optional(Schema.String),
	/** a card's heading: "Want me to look into this?" */
	title: Schema.optional(Schema.String),
	layout: Schema.optional(Schema.Literals(["chip", "card"])),
	/** more choices on a card: "Don't suggest in this channel" */
	actions: Schema.optional(Schema.Array(Schema.Struct({ id: Schema.String, label: Schema.String }))),
	/** why the last request was refused, as a sentence */
	notice: Schema.optional(Schema.String),
})
export type SuggestProps = typeof SuggestProps.Type

const SuggestModel = Schema.Struct({
	whyOpen: Schema.Boolean,
	acting: Schema.NullOr(Schema.Literals(["accept", "dismiss", "undo"])),
})
type SuggestModel = typeof SuggestModel.Type

export const SuggestMessage = UiSchema.TaggedEnum({
	ClickedAccept: { value: Schema.String },
	ClickedDismiss: {},
	ClickedUndo: {},
	ToggledWhy: { open: Schema.Boolean },
	ClickedAction: { action: Schema.String },
})

export const SuggestEvents = UiSchema.TaggedEnum({
	RequestedAccept: { id: Schema.String, value: Schema.String },
	RequestedDismiss: { id: Schema.String },
	/** undo an auto-applied value: the app clears or restores the property */
	RequestedUndo: { id: Schema.String },
	/** the reason was asked for; load it if `reason` is missing */
	OpenedWhy: { id: Schema.String },
	RequestedAction: { id: Schema.String, action: Schema.String },
})

const values = (props: SuggestProps) => [props.value, ...(props.alternatives ?? [])]
const acceptable = (props: SuggestProps) =>
	props.canAccept !== false && (props.status === "pending" || (props.status === "undone" && props.reapply !== undefined))

/** Accepting and dismissing dispose of the suggestion for good, so both name what they apply to. */
const SuggestAgent = Agent.contract({
	component: "Suggestion",
	message: SuggestMessage,
	id: (props: SuggestProps) => props.agentId ?? `suggestion:${props.id}`,
	label: (_model: SuggestModel, props) => `Suggested ${props.field.toLowerCase()}: ${props.value.label}`,
	snapshot: {
		schema: Schema.Struct({
			field: Schema.String,
			value: Schema.String,
			label: Schema.String,
			status: Schema.String,
			reason: Schema.NullOr(Schema.String),
			notice: Schema.NullOr(Schema.String),
		}),
		from: (_model, props) => ({
			field: props.field,
			value: props.value.value,
			label: props.value.label,
			status: props.status,
			reason: props.reason ?? null,
			notice: props.notice ?? null,
		}),
	},
	choices: (_model, props) => values(props).map((v) => ({ value: v.value, label: v.label })),
	actions: {
		ClickedAccept: {
			description: "Accept the suggestion with one of its values (see page_query), or apply an undone one again",
			consequential: true,
			target: (_model, props) => ({ id: props.id, status: props.status, value: props.value.value }),
			enabled: (_model, props) => acceptable(props),
			check: (_model, props, message: { readonly value: string }) =>
				values(props).some((v) => v.value === message.value)
					? undefined
					: `${message.value} isn't one of the suggested values.`,
			settled: (_model, props) =>
				(props.status !== "pending" && props.status !== "undone") || props.notice !== undefined,
		},
		ClickedDismiss: {
			description: "Dismiss the suggestion. It won't come back.",
			consequential: true,
			target: (_model, props) => ({ id: props.id, status: props.status, value: props.value.value }),
			enabled: (_model, props) => props.status === "pending",
			settled: (_model, props) => props.status !== "pending" || props.notice !== undefined,
		},
		ClickedUndo: {
			description: "Undo a value that was applied automatically",
			enabled: (_model, props) => props.status === "auto-applied",
			settled: (_model, props) => props.status !== "auto-applied" || props.notice !== undefined,
		},
		ClickedAction: {
			description: "Choose one of the card's other actions, by id",
			enabled: (_model, props) => (props.actions ?? []).length > 0,
			check: (_model, props, message: { readonly action: string }) =>
				(props.actions ?? []).some((a) => a.id === message.action)
					? undefined
					: `${message.action} isn't one of the actions.`,
		},
	},
})

const styles = stylex.create({
	chip: {
		display: "inline-flex",
		alignItems: "center",
		gap: space.xs,
		maxWidth: "100%",
		minHeight: 28,
		paddingInlineStart: space.md,
		paddingInlineEnd: space.xs,
		borderRadius: radius.md,
		borderWidth: 1,
		borderStyle: "dashed",
		borderColor: color.controlLine,
		backgroundColor: color.panel,
		color: color.fg,
		fontSize: font.sm,
	},
	settled: { borderStyle: "solid", borderColor: color.line, backgroundColor: "transparent", color: color.muted },
	spark: { color: color.agent },
	label: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0 },
	field: { color: color.faint },
	icon: {
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		width: 22,
		height: 22,
		padding: 0,
		borderWidth: 0,
		borderRadius: radius.sm,
		backgroundColor: { default: "transparent", ":hover:not(:disabled)": color.hover },
		color: { default: color.muted, ":hover:not(:disabled)": color.fg },
		fontFamily: "inherit",
		fontSize: font.sm,
		cursor: { default: "pointer", ":disabled": "default" },
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		transitionProperty: "background-color, color",
		transitionDuration: motion.fast,
	},
	busy: { color: color.faint, fontStyle: "italic" },
	quiet: { fontSize: font.sm, color: color.faint },
	shimmer: {
		display: "inline-block",
		width: 96,
		height: 12,
		borderRadius: radius.sm,
		backgroundImage: `linear-gradient(90deg, ${color.hover}, ${color.selected}, ${color.hover})`,
		backgroundSize: "200% 100%",
		animationName: stylex.keyframes({
			"0%": { backgroundPosition: "100% 0" },
			"100%": { backgroundPosition: "-100% 0" },
		}),
		animationDuration: { default: "1.4s", "@media (prefers-reduced-motion: reduce)": "0s" },
		animationIterationCount: "infinite",
	},
	notice: { fontSize: font.sm, color: color.danger },
	why: { display: "flex", flexDirection: "column", gap: space.sm, padding: space.md, maxWidth: 320, fontSize: font.sm },
	whyHead: { display: "flex", alignItems: "center", gap: space.sm, color: color.muted },
	whyText: { margin: 0, lineHeight: 1.5, color: color.fg, whiteSpace: "pre-wrap" },
	alternatives: { display: "flex", flexWrap: "wrap", gap: space.xs },
	card: {
		display: "flex",
		flexDirection: "column",
		gap: space.md,
		padding: space.xl,
		borderRadius: radius.lg,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.overlay,
		boxShadow: shadow.md,
	},
	cardDone: { boxShadow: "none", backgroundColor: color.panel },
	cardHead: { display: "flex", alignItems: "center", gap: space.sm, flexWrap: "wrap" },
	cardTitle: { margin: 0, fontSize: font.base, fontWeight: 600, letterSpacing: "-0.01em" },
	cardReason: { margin: 0, fontSize: font.sm, color: color.muted, lineHeight: 1.5 },
	footer: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm },
})

const OUTCOME: Partial<Record<SuggestStatus, string>> = {
	accepted: "Accepted",
	dismissed: "Dismissed",
	undone: "Undone",
	stale: "No longer applies",
	unavailable: "No longer available",
	none: "No suggestions",
}

export const Suggest = Html.component({
	name: "Suggest",
	props: SuggestProps,
	model: SuggestModel,
	message: SuggestMessage,
	events: SuggestEvents,
	slots: ["detail"],
}).make({
	init: () => ({ whyOpen: false, acting: null }),
	subscriptions: ($) => [SuggestAgent($)],
	update: {
		ClickedAccept: ($, { value }) =>
			acceptable($.props) && values($.props).some((v) => v.value === value)
				? $.evolve({ acting: "accept", whyOpen: false }).emit(SuggestEvents.RequestedAccept({ id: $.props.id, value }))
				: $.model,
		ClickedDismiss: ($) =>
			$.props.status === "pending"
				? $.evolve({ acting: "dismiss", whyOpen: false }).emit(SuggestEvents.RequestedDismiss({ id: $.props.id }))
				: $.model,
		ClickedUndo: ($) =>
			$.props.status === "auto-applied"
				? $.evolve({ acting: "undo" }).emit(SuggestEvents.RequestedUndo({ id: $.props.id }))
				: $.model,
		ToggledWhy: ($, { open }) =>
			open && !$.model.whyOpen
				? $.evolve({ whyOpen: true }).emit(SuggestEvents.OpenedWhy({ id: $.props.id }))
				: $.evolve({ whyOpen: open }),
		ClickedAction: ($, { action }) =>
			($.props.actions ?? []).some((a) => a.id === action)
				? $.emit(SuggestEvents.RequestedAction({ id: $.props.id, action }))
				: $.model,
	},
	view: (h, model) => {
		const p = h.props
		// optimistic: the request is out, until the status moves or the app says why not
		const waitingOn =
			model.acting !== null &&
			p.notice === undefined &&
			((model.acting === "undo" && p.status === "auto-applied") ||
				(model.acting === "accept" && p.status === "undone") ||
				(model.acting !== "undo" && p.status === "pending"))
				? model.acting
				: null
		const whyId = `suggest-why-${p.id.replaceAll(/[^a-zA-Z0-9_-]/gu, "-")}`
		const label = `${p.field}: ${p.value.label}`
		const iconButton = (text: string, aria: string, message: typeof SuggestMessage.Type, disabled = false) =>
			h.button
				.attrs({ type: "button", "aria-label": aria, title: aria, ...sx(styles.icon) })
				.disabled(disabled)
				.on("click", message)
				.children(h.span.attrs({ "aria-hidden": "true" }).children(text))
		const why =
			p.reason !== undefined || p.reasonLoading === true || p.status === "pending"
				? [
						PopoverTrigger(h, { target: whyId, style: styles.icon })
							.attrs({ "aria-label": `Why ${p.value.label}?`, title: "Why?" })
							.children("?"),
						Popover(h, {
							id: whyId,
							open: model.whyOpen,
							label: `Why ${p.value.label}`,
							onToggle: (open) => SuggestMessage.ToggledWhy({ open }),
							children: [
								h.div.attrs(sx(styles.why)).children(
									h.div.attrs(sx(styles.whyHead)).children(AiMark(h, { label: p.source ?? "AI" }), `suggests ${label}`),
									p.reasonLoading === true || (p.reason === undefined && model.whyOpen)
										? h.span
												.attrs({ role: "status", ...sx(styles.shimmer) })
												.attrs({ "aria-label": "Loading the reason" })
										: h.p.attrs(sx(styles.whyText)).children(p.reason ?? "No reason was given."),
									(p.alternatives ?? []).length > 0 &&
										acceptable(p) &&
										h.div.attrs(sx(styles.alternatives)).children(
											h.span.attrs(sx(styles.quiet)).children("Also considered:"),
											...(p.alternatives ?? []).map((alt) =>
												h.button
													.key(alt.value)
													.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "outline" })) })
													.on("click", SuggestMessage.ClickedAccept({ value: alt.value }))
													.children(alt.label),
											),
										),
								),
							],
						}),
					]
				: []
		const notice = p.notice !== undefined && h.span.attrs({ role: "alert", ...sx(styles.notice) }).children(p.notice)

		if (p.layout === "card") {
			const done = p.status !== "pending" && p.status !== "processing"
			return h.section
				.attrs({ "aria-label": p.title ?? `Suggestion: ${label}`, ...sx(styles.card, done && styles.cardDone) })
				.children(
					h.div
						.attrs(sx(styles.cardHead))
						.children(
							AiMark(h, { label: p.source ?? "Suggestion" }),
							h.h3.attrs(sx(styles.cardTitle)).children(p.title ?? label),
						),
					p.reason !== undefined && h.p.attrs(sx(styles.cardReason)).children(p.reason),
					h.slots.detail,
					h.div.attrs({ role: "status", ...sx(styles.footer) }).children(
						p.status === "processing" && h.span.attrs(sx(styles.shimmer)),
						p.status === "pending" &&
							waitingOn === null && [
								acceptable(p) &&
									h.button
										.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", tone: "primary" })) })
										.on("click", SuggestMessage.ClickedAccept({ value: p.value.value }))
										.children(p.acceptLabel ?? "Accept"),
								h.button
									.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm" })) })
									.on("click", SuggestMessage.ClickedDismiss())
									.children(p.dismissLabel ?? "Dismiss"),
								...(p.actions ?? []).map((a) =>
									h.button
										.key(a.id)
										.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) })
										.on("click", SuggestMessage.ClickedAction({ action: a.id }))
										.children(a.label),
								),
							],
						waitingOn !== null &&
							h.span
								.attrs(sx(styles.busy))
								.children(waitingOn === "accept" ? "Accepting…" : waitingOn === "dismiss" ? "Dismissing…" : "Undoing…"),
						p.status === "auto-applied" && [
							h.span.attrs(sx(styles.quiet)).children("Applied automatically"),
							waitingOn === null &&
								h.button
									.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm" })) })
									.on("click", SuggestMessage.ClickedUndo())
									.children("Undo"),
						],
						OUTCOME[p.status] !== undefined && h.span.attrs(sx(styles.quiet)).children(OUTCOME[p.status]),
						p.status === "undone" &&
							acceptable(p) &&
							waitingOn === null &&
							h.button
								.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm" })) })
								.on("click", SuggestMessage.ClickedAccept({ value: p.value.value }))
								.children(p.reapply ?? "Apply again"),
						notice,
					),
				)
		}

		if (p.status === "processing") {
			return h.span
				.attrs({ role: "status", "aria-label": `Finding a suggested ${p.field.toLowerCase()}`, ...sx(styles.chip) })
				.children(
					h.span.attrs({ "aria-hidden": "true", ...sx(styles.spark) }).children("✦"),
					h.span.attrs(sx(styles.shimmer)),
				)
		}
		if (p.status === "auto-applied") {
			return h.span
				.attrs({ role: "group", "aria-label": `${label}, applied automatically`, ...sx(styles.chip, styles.settled) })
				.children(
					p.value.glyph !== undefined && GlyphView(h, p.value.glyph),
					h.span.attrs(sx(styles.label)).children(p.value.label),
					AiMark(h, {
						label: "Auto",
						title: `Applied automatically${p.source === undefined ? "" : ` by ${p.source}`}`,
					}),
					...why,
					waitingOn === null
						? iconButton("↺", `Undo ${p.value.label}`, SuggestMessage.ClickedUndo())
						: h.span.attrs(sx(styles.busy)).children("Undoing…"),
					notice,
				)
		}
		if (p.status === "undone") {
			return h.span
				.attrs({ role: "group", "aria-label": `${label}, undone`, ...sx(styles.quiet) })
				.children(
					`${label} · ${OUTCOME.undone}`,
					acceptable(p) &&
						(waitingOn === null
							? iconButton("↻", `${p.reapply ?? "Apply again"}: ${p.value.label}`, SuggestMessage.ClickedAccept({ value: p.value.value }))
							: h.span.attrs({ role: "status", ...sx(styles.busy) }).children("Accepting…")),
					notice,
				)
		}
		if (p.status !== "pending") {
			return OUTCOME[p.status] === undefined
				? h.span.attrs({ role: "status" })
				: h.span
						.attrs({ role: "status", ...sx(styles.quiet) })
						.children(p.status === "none" ? OUTCOME.none : `${label} · ${OUTCOME[p.status]}`)
		}
		return h.span
			.attrs({ role: "group", "aria-label": `Suggested ${label}`, ...sx(styles.chip) })
			.children(
				h.span.attrs({ "aria-hidden": "true", ...sx(styles.spark) }).children("✦"),
				p.value.glyph !== undefined && GlyphView(h, p.value.glyph),
				h.span.attrs(sx(styles.label)).children(p.value.label),
				waitingOn !== null
					? h.span
							.attrs({ role: "status", ...sx(styles.busy) })
							.children(waitingOn === "accept" ? "Accepting…" : "Dismissing…")
					: [
							acceptable(p) &&
								iconButton(
									"✓",
									`${p.acceptLabel ?? "Accept"} ${p.value.label}`,
									SuggestMessage.ClickedAccept({ value: p.value.value }),
								),
							iconButton("✕", `${p.dismissLabel ?? "Dismiss"} ${p.value.label}`, SuggestMessage.ClickedDismiss()),
							...why,
						],
				notice,
			)
	},
})
