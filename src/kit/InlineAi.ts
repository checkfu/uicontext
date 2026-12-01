import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { contract } from "../agent/Agent.ts"
import { buttonStyle } from "../Button.ts"
import { sx } from "../Sx.ts"
import { Tip } from "../Tip.ts"
import { color, font, motion, radius, shadow, space } from "../tokens.stylex.ts"
import { AiMark, Attribution, AttributionData } from "./Attribution.ts"
import { InlineDiff } from "./Diff.ts"
import { Prose } from "./Prose.ts"
import { Stream } from "./Stream.ts"

// K-INLINE-AI: generate, rewrite or summarize in place, with keep, try again and discard. The run is
// the app's: this component asks (`RequestedGenerate` with the prompt), shows what streams back, and
// asks again to keep it, retry or discard it. Nothing lands in the document until it's kept.
//
// Two variants:
// - `block`: a prompt box with quick actions, the streamed answer (as a word diff against the
//   selection when `original` is given), and keep options ("Replace selection", "Insert below").
//   It sits in K-EDITOR's `aside` slot under the selected text, or stands alone as an AI block.
// - `cell`: one table cell or property an AI fills: run, generating, generated (marked as AI), out of
//   date when its inputs changed, failed, refused, or edited by a person.

export const InlineAiStatus = Schema.Literals([
	/** nothing asked yet: the prompt is open (block), or a run button (cell) */
	"idle",
	"waiting",
	"streaming",
	/** an answer to keep or discard (block) */
	"proposed",
	/** generated and in place (cell, or an AI block's content) */
	"done",
	"kept",
	"discarded",
	"failed",
	/** not allowed: no credits, AI switched off, a plan without it; `notice` says which */
	"refused",
	/** its inputs changed since it was generated */
	"stale",
	/** a person typed over it: no AI mark, and automatic runs skip it */
	"edited",
])
export type InlineAiStatus = typeof InlineAiStatus.Type

export const InlineAiPreset = Schema.Struct({ id: Schema.String, label: Schema.String, prompt: Schema.String, group: Schema.optional(Schema.String) })
export type InlineAiPreset = typeof InlineAiPreset.Type

export const KeepOption = Schema.Struct({ id: Schema.String, label: Schema.String })

export const InlineAiProps = Schema.Struct({
	agentId: Schema.optional(Schema.String),
	id: Schema.String,
	variant: Schema.optional(Schema.Literals(["block", "cell"])),
	status: InlineAiStatus,
	/** the answer so far, as Markdown */
	result: Schema.String,
	/** the text being rewritten: the answer shows as a diff against it */
	original: Schema.optional(Schema.String),
	/** the prompt this answer came from */
	prompt: Schema.optional(Schema.String),
	/** quick actions offered before anything is typed: "Improve writing", "Make shorter" */
	presets: Schema.optional(Schema.Array(InlineAiPreset)),
	/** how to keep it; the first is the main one (default: "Keep") */
	keepOptions: Schema.optional(Schema.Array(KeepOption)),
	placeholder: Schema.optional(Schema.String),
	/** for failed and refused: what went wrong and what to do, as a sentence */
	notice: Schema.optional(Schema.String),
	/** what a run costs, said before it runs: "Uses 1 credit" */
	usage: Schema.optional(Schema.String),
	/** already formatted: "Generated 2 minutes ago" */
	generatedAt: Schema.optional(Schema.String),
	by: Schema.optional(AttributionData),
	/** false: shows the answer but can't run, keep or retry (a viewer, a read-only cell) */
	canRun: Schema.optional(Schema.Boolean),
	/** the cell's field, for its accessible name */
	label: Schema.optional(Schema.String),
})
export type InlineAiProps = typeof InlineAiProps.Type

// `usageTip`: the cell's Generate button shows what a run costs in a tooltip
const InlineAiModel = Schema.Struct({
	draft: Schema.String,
	showDiff: Schema.Boolean,
	acting: Schema.NullOr(Schema.String),
	usageTip: Schema.Boolean,
})
type InlineAiModel = typeof InlineAiModel.Type

export const InlineAiMessage = UiSchema.TaggedEnum({
	UpdatedDraft: { value: Schema.String },
	Asked: { prompt: Schema.String },
	SubmittedDraft: {},
	ClickedPreset: { preset: Schema.String },
	ClickedKeep: { option: Schema.String },
	ClickedRetry: {},
	ClickedDiscard: {},
	ClickedStop: {},
	ClickedRun: {},
	ToggledDiff: {},
	PressedEscape: {},
	RequestedOpenUsageTip: {},
	RequestedCloseUsageTip: {},
})

export type InlineAiMessage = typeof InlineAiMessage.Type

export const InlineAiEvents = UiSchema.TaggedEnum({
	/** a new run; on a proposal, the prompt refines it */
	RequestedGenerate: { id: Schema.String, prompt: Schema.String, preset: Schema.NullOr(Schema.String) },
	RequestedKeep: { id: Schema.String, option: Schema.String },
	/** a new run with the same prompt */
	RequestedRetry: { id: Schema.String, prompt: Schema.String },
	RequestedDiscard: { id: Schema.String },
	RequestedStop: { id: Schema.String },
})

const running = (s: InlineAiStatus) => s === "waiting" || s === "streaming"
const allowed = (p: InlineAiProps) => p.canRun !== false
const keepOptions = (p: InlineAiProps) => (p.keepOptions !== undefined && p.keepOptions.length > 0 ? p.keepOptions : [{ id: "keep", label: "Keep" }])
const retryable = (p: InlineAiProps) =>
	allowed(p) && (p.status === "proposed" || p.status === "failed" || p.status === "done" || p.status === "stale" || p.status === "refused")
const excerpt = (text: string, max: number) => (text.length > max ? `${text.slice(0, max)}…` : text)
const fingerprint = (text: string) => {
	let hash = 5381
	for (let i = 0; i < text.length; i += 1) hash = ((hash << 5) + hash + text.charCodeAt(i)) | 0
	return (hash >>> 0).toString(36)
}

const InlineAiAgent = contract({
	component: "InlineAi",
	message: InlineAiMessage,
	id: (props: InlineAiProps) => props.agentId ?? `inline-ai:${props.id}`,
	label: (_model: InlineAiModel, props) => props.label ?? (props.variant === "cell" ? "AI cell" : "AI writing"),
	snapshot: {
		schema: Schema.Struct({
			status: Schema.String,
			prompt: Schema.NullOr(Schema.String),
			result: Schema.String,
			notice: Schema.NullOr(Schema.String),
			presets: Schema.Array(Schema.String),
		}),
		from: (_model, props) => ({
			status: props.status,
			prompt: props.prompt ?? null,
			result: excerpt(props.result, 600),
			notice: props.notice ?? null,
			presets: (props.presets ?? []).map((p) => p.id),
		}),
	},
	choices: (_model, props) => [...(props.presets ?? []).map((p) => ({ value: p.id, label: p.label })), ...keepOptions(props).map((k) => ({ value: k.id, label: k.label }))],
	actions: {
		Asked: {
			description: "Ask the AI to write or rewrite, in your own words",
			enabled: (_model, props) => allowed(props) && !running(props.status) && props.variant !== "cell",
			settled: (_model, props) => running(props.status) || props.status === "proposed" || props.notice !== undefined,
		},
		ClickedPreset: {
			description: "Run one of the quick actions, by id (see page_query)",
			enabled: (_model, props) => allowed(props) && !running(props.status) && (props.presets ?? []).length > 0,
			check: (_model, props, m: { readonly preset: string }) =>
				(props.presets ?? []).some((p) => p.id === m.preset) ? undefined : `${m.preset} isn't a quick action.`,
		},
		ClickedRun: {
			description: "Generate this cell's value",
			enabled: (_model, props) => props.variant === "cell" && allowed(props) && (props.status === "idle" || props.status === "stale" || props.status === "failed"),
		},
		ClickedKeep: {
			description: "Keep the proposed text: it goes into the document",
			enabled: (_model, props) => allowed(props) && props.status === "proposed",
			consequential: true,
			target: (_model, props) => ({ id: props.id, status: props.status, result: fingerprint(props.result) }),
			check: (_model, props, m: { readonly option: string }) =>
				keepOptions(props).some((k) => k.id === m.option) ? undefined : `${m.option} isn't a way to keep it.`,
		},
		ClickedRetry: { description: "Run the same prompt again", enabled: (_model, props) => retryable(props) },
		ClickedDiscard: { description: "Throw the proposal away", enabled: (_model, props) => props.status === "proposed" || running(props.status) },
		ClickedStop: {
			description: "Stop the answer being written",
			enabled: (_model, props) => running(props.status),
			settled: (_model, props) => !running(props.status),
		},
	},
})

const styles = stylex.create({
	card: {
		display: "flex",
		flexDirection: "column",
		borderRadius: radius.lg,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.overlay,
		boxShadow: shadow.lg,
		overflow: "hidden",
		fontSize: font.base,
		color: color.fg,
	},
	answer: {
		paddingBlock: space.lg,
		paddingInline: space.xl,
		maxHeight: "min(50vh, 420px)",
		overflowY: "auto",
		borderBottomWidth: 1,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
		fontSize: font.lg,
		lineHeight: 1.6,
	},
	prompt: { display: "flex", alignItems: "center", gap: space.sm, paddingBlock: space.sm, paddingInlineStart: space.lg, paddingInlineEnd: space.sm },
	input: {
		flexGrow: 1,
		minWidth: 0,
		height: 32,
		paddingInline: space.xs,
		borderWidth: 0,
		backgroundColor: "transparent",
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.lg,
		outline: { default: "none", ":focus": "2px solid transparent" },
		"::placeholder": { color: color.faint },
	},
	send: {
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		width: 28,
		height: 28,
		flexShrink: 0,
		padding: 0,
		borderWidth: 0,
		borderRadius: radius.full,
		backgroundColor: { default: color.accent, ":disabled": color.selected },
		transitionProperty: "background-color, color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
		color: { default: color.accentFg, ":disabled": color.faint },
		fontSize: font.base,
		cursor: { default: "pointer", ":disabled": "default" },
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: 2,
	},
	presets: {
		display: "flex",
		flexDirection: "column",
		paddingBlock: space.xs,
		borderTopWidth: 1,
		borderTopStyle: "solid",
		borderTopColor: color.line,
	},
	presetGroup: {
		paddingInline: space.md,
		marginInline: space.xs,
		paddingTop: space.md,
		paddingBottom: space.xs,
		fontSize: font.xs,
		fontWeight: 500,
		color: color.muted,
	},
	preset: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		minHeight: 32,
		marginInline: space.xs,
		paddingBlock: 0,
		paddingInline: space.md,
		borderWidth: 0,
		borderRadius: radius.sm,
		backgroundColor: { default: "transparent", ":hover": color.hover, ":focus-visible": color.hover },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.sm,
		textAlign: "start",
		cursor: "pointer",
		outline: { default: "none", ":focus": "2px solid transparent" },
		transitionProperty: "background-color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
	},
	presetMark: { color: color.muted },
	footer: {
		display: "flex",
		flexWrap: "wrap",
		alignItems: "center",
		gap: space.sm,
		minHeight: 44,
		paddingBlock: space.sm,
		paddingInlineStart: space.lg,
		paddingInlineEnd: space.sm,
		borderTopWidth: 1,
		borderTopStyle: "solid",
		borderTopColor: color.line,
	},
	spacer: { flexGrow: 1 },
	meta: { fontSize: font.xs, color: color.faint, fontVariantNumeric: "tabular-nums" },
	notice: { margin: 0, paddingBlock: space.md, paddingInline: space.lg, fontSize: font.sm, color: color.danger },
	refused: { color: color.muted },
	outcome: { margin: 0, paddingBlock: space.md, paddingInline: space.lg, fontSize: font.sm, color: color.muted },
	toggle: {
		padding: 0,
		borderWidth: 0,
		backgroundColor: "transparent",
		color: color.muted,
		fontFamily: "inherit",
		fontSize: font.xs,
		cursor: "pointer",
		textDecorationLine: { default: "none", ":hover": "underline" },
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	// cell
	cell: {
		display: "flex",
		alignItems: "center",
		gap: space.xs,
		minWidth: 0,
		minHeight: 24,
		fontSize: font.base,
		color: color.fg,
	},
	cellText: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0 },
	cellMark: { flexShrink: 0, color: color.agent, fontSize: font.xs },
	cellButton: {
		display: "inline-flex",
		alignItems: "center",
		gap: space.xs,
		flexShrink: 0,
		height: 24,
		paddingInline: space.sm,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: radius.md,
		backgroundColor: { default: color.panel, ":hover": color.hover },
		boxShadow: shadow.sm,
		color: color.fg,
		fontWeight: 500,
		transitionProperty: "background-color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
		fontFamily: "inherit",
		fontSize: font.sm,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	icon: {
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		flexShrink: 0,
		width: 24,
		height: 24,
		padding: 0,
		borderWidth: 0,
		borderRadius: radius.sm,
		backgroundColor: { default: "transparent", ":hover": color.hover },
		color: { default: color.muted, ":hover": color.fg },
		fontSize: font.sm,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	shimmer: {
		flexGrow: 1,
		height: 10,
		maxWidth: 140,
		borderRadius: radius.sm,
		backgroundImage: `linear-gradient(90deg, ${color.hover}, ${color.selected}, ${color.hover})`,
		backgroundSize: "200% 100%",
		animationName: stylex.keyframes({ "0%": { backgroundPosition: "100% 0" }, "100%": { backgroundPosition: "-100% 0" } }),
		animationDuration: { default: "1.4s", "@media (prefers-reduced-motion: reduce)": "0s" },
		animationIterationCount: "infinite",
	},
	dot: { width: 6, height: 6, flexShrink: 0, borderRadius: radius.full, backgroundColor: color.warning },
	staleText: { color: color.muted },
	failedText: { color: color.danger, fontSize: font.sm },
	refusedText: { color: color.faint, fontSize: font.sm, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	fade: { transitionProperty: "opacity", transitionDuration: motion.base },
})

const send = (preset: InlineAiPreset | undefined, prompt: string, id: string) =>
	InlineAiEvents.RequestedGenerate({ id, prompt, preset: preset?.id ?? null })

export const InlineAi = Html.component({
	name: "InlineAi",
	props: InlineAiProps,
	model: InlineAiModel,
	message: InlineAiMessage,
	events: InlineAiEvents,
	restore: (model) => ({ ...model, usageTip: false }),
}).make({
	init: () => ({ draft: "", showDiff: true, acting: null, usageTip: false }),
	subscriptions: ($) => [InlineAiAgent($)],
	update: {
		UpdatedDraft: ($, { value }) => $.evolve({ draft: value }),
		Asked: ($, { prompt }) =>
			allowed($.props) && !running($.props.status) && prompt.trim() !== ""
				? $.evolve({ draft: "", acting: "generate" }).emit(send(undefined, prompt.trim(), $.props.id))
				: $.model,
		SubmittedDraft: ($) =>
			allowed($.props) && !running($.props.status) && $.model.draft.trim() !== ""
				? $.evolve({ draft: "", acting: "generate" }).emit(send(undefined, $.model.draft.trim(), $.props.id))
				: $.model,
		ClickedPreset: ($, { preset }) => {
			const found = ($.props.presets ?? []).find((p) => p.id === preset)
			return found !== undefined && allowed($.props) && !running($.props.status)
				? $.evolve({ draft: "", acting: "generate" }).emit(send(found, found.prompt, $.props.id))
				: $.model
		},
		ClickedRun: ($) =>
			allowed($.props) && !running($.props.status)
				? $.evolve({ acting: "generate" }).emit(send(undefined, $.props.prompt ?? "", $.props.id))
				: $.model,
		ClickedKeep: ($, { option }) =>
			allowed($.props) && $.props.status === "proposed" && keepOptions($.props).some((k) => k.id === option)
				? $.evolve({ acting: "keep" }).emit(InlineAiEvents.RequestedKeep({ id: $.props.id, option }))
				: $.model,
		ClickedRetry: ($) =>
			retryable($.props)
				? $.evolve({ acting: "generate" }).emit(InlineAiEvents.RequestedRetry({ id: $.props.id, prompt: $.props.prompt ?? "" }))
				: $.model,
		ClickedDiscard: ($) => $.evolve({ acting: "discard" }).emit(InlineAiEvents.RequestedDiscard({ id: $.props.id })),
		PressedEscape: ($) =>
			running($.props.status)
				? $.emit(InlineAiEvents.RequestedStop({ id: $.props.id }))
				: $.evolve({ acting: "discard" }).emit(InlineAiEvents.RequestedDiscard({ id: $.props.id })),
		ClickedStop: ($) => (running($.props.status) ? $.emit(InlineAiEvents.RequestedStop({ id: $.props.id })) : $.model),
		ToggledDiff: ($) => $.evolve({ showDiff: (s) => !s }),
		RequestedOpenUsageTip: ($) => $.evolve({ usageTip: true }),
		RequestedCloseUsageTip: ($) => $.evolve({ usageTip: false }),
	},
	view: (h, model) => (h.props.variant === "cell" ? cellView(h, h.props, model) : blockView(h, h.props, model)),
})

type H = Html.H<InlineAiMessage>

const blockView = (h: H, p: InlineAiProps, model: InlineAiModel) => {
	const busy = running(p.status)
	const showAnswer = busy || p.status === "proposed" || p.status === "done" || ((p.status === "failed" || p.status === "refused") && p.result !== "")
	const diffable = p.original !== undefined && p.original.trim() !== "" && (p.status === "proposed" || p.status === "done")
	const presets = p.presets ?? []
	const canAsk = allowed(p) && !busy && p.status !== "kept" && p.status !== "discarded"
	const showPresets = canAsk && model.draft === "" && presets.length > 0 && (p.status === "idle" || p.status === "failed")
	const keep = keepOptions(p)
	let group = ""
	return h.section
		.attrs({ "aria-label": "AI writing", "aria-busy": busy ? "true" : "false", ...sx(styles.card) })
		.on("keydown", ({ key }) => (key === "Escape" ? InlineAiMessage.PressedEscape() : undefined), { preventDefault: true })
		.children(
			showAnswer &&
				h.div.attrs({ "aria-live": "polite", ...sx(styles.answer) }).children(
					busy
						? Stream(h, {
								status: p.status === "waiting" ? "waiting" : "streaming",
								text: p.result,
								waitingLabel: "Writing…",
								onStop: InlineAiMessage.ClickedStop(),
							})
						: diffable && model.showDiff
							? InlineDiff(h, { before: p.original ?? "", after: p.result, label: "Proposed changes" })
							: Prose(h, p.result),
				),
			(p.status === "failed" || p.status === "refused") &&
				h.p
					.attrs({ role: "alert", ...sx(styles.notice, p.status === "refused" && styles.refused) })
					.children(p.notice ?? (p.status === "failed" ? "Couldn't write that. Try again." : "AI isn't available here.")),
			(p.status === "kept" || p.status === "discarded") &&
				h.p.attrs({ role: "status", ...sx(styles.outcome) }).children(p.status === "kept" ? "Kept." : "Discarded."),
			canAsk &&
				h.form
					.attrs(sx(styles.prompt))
					.on("submit", InlineAiMessage.SubmittedDraft())
					.children(
						AiMark(h),
						h.input
							.attrs({
								type: "text",
								name: "prompt",
								autocomplete: "off",
								autofocus: "",
								"aria-label": p.status === "proposed" ? "Tell AI what to change" : "Ask AI",
								placeholder: p.placeholder ?? (p.status === "proposed" ? "Tell AI what to change…" : "Ask AI to edit or write…"),
								...sx(styles.input),
							})
							.value(model.draft)
							.on("input", ({ value }) => InlineAiMessage.UpdatedDraft({ value })),
						h.button
							.attrs({ type: "submit", "aria-label": "Send", title: "Send", ...sx(styles.send) })
							.disabled(model.draft.trim() === "")
							.children(h.span.attrs({ "aria-hidden": "true" }).children("↑")),
					),
			showPresets &&
				h.div.attrs({ role: "group", "aria-label": "Quick actions", ...sx(styles.presets) }).children(
					...presets.flatMap((preset) => {
						const heading = preset.group !== undefined && preset.group !== group ? preset.group : null
						group = preset.group ?? group
						const button = h.button
							.key(preset.id)
							.attrs({ type: "button", ...sx(styles.preset) })
							.on("click", InlineAiMessage.ClickedPreset({ preset: preset.id }))
							.children(h.span.attrs({ "aria-hidden": "true", ...sx(styles.presetMark) }).children("✦"), preset.label)
						return heading === null ? [button] : [h.div.key(`g:${heading}`).attrs(sx(styles.presetGroup)).children(heading), button]
					}),
				),
			(p.status === "proposed" || p.status === "failed" || p.status === "done" || p.usage !== undefined || p.by !== undefined) &&
				p.status !== "idle" &&
				h.div.attrs(sx(styles.footer)).children(
					p.status === "proposed" &&
						allowed(p) &&
						keep.map((option, i) =>
							h.button
								.key(option.id)
								.attrs({
									type: "button",
									...sx(...buttonStyle({ size: "sm", tone: i === 0 ? "accent" : "neutral", emphasis: i === 0 ? "solid" : "ghost" })),
								})
								.disabled(model.acting === "keep")
								.on("click", InlineAiMessage.ClickedKeep({ option: option.id }))
								.children(option.label),
						),
					p.status === "proposed" &&
						h.button
							.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) })
							.on("click", InlineAiMessage.ClickedDiscard())
							.children("Discard"),
					retryable(p) &&
						h.button
							.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) })
							.on("click", InlineAiMessage.ClickedRetry())
							.children("Try again"),
					h.span.attrs(sx(styles.spacer)),
					diffable &&
						h.button
							.attrs({ type: "button", "aria-pressed": model.showDiff ? "true" : "false", ...sx(styles.toggle) })
							.on("click", InlineAiMessage.ToggledDiff())
							.children(model.showDiff ? "Hide changes" : "Show changes"),
					p.by !== undefined && Attribution(h, { ...p.by, compact: true }),
					p.generatedAt !== undefined && h.span.attrs(sx(styles.meta)).children(p.generatedAt),
					p.usage !== undefined && h.span.attrs(sx(styles.meta)).children(p.usage),
				),
			p.status === "idle" && p.usage !== undefined && h.div.attrs(sx(styles.footer)).children(h.span.attrs(sx(styles.meta)).children(p.usage)),
		)
}

const cellView = (h: H, p: InlineAiProps, model: InlineAiModel) => {
	const label = p.label ?? "AI value"
	const can = allowed(p)
	const button = (text: string) =>
		h.button
			.attrs({ type: "button", ...sx(styles.cellButton) })
			.on("click", InlineAiMessage.ClickedRun())
			.children(h.span.attrs({ "aria-hidden": "true" }).children("✦"), text)
	// what a run costs is a detail the cell has no room for: a tooltip, which also describes the button
	const run = (text: string) =>
		p.usage === undefined
			? button(text)
			: Tip(h, {
					open: model.usageTip,
					text: p.usage,
					onRequestedOpen: InlineAiMessage.RequestedOpenUsageTip(),
					onRequestedClose: InlineAiMessage.RequestedCloseUsageTip(),
					trigger: (tooltip) => tooltip.trigger(button(text)),
				})
	const regenerate = (title: string) =>
		can &&
		h.button
			.attrs({ type: "button", "aria-label": `${title}: ${label}`, title, ...sx(styles.icon) })
			.on("click", p.status === "failed" || p.status === "stale" ? InlineAiMessage.ClickedRun() : InlineAiMessage.ClickedRetry())
			.children(h.span.attrs({ "aria-hidden": "true" }).children("↻"))
	const text = (value: string, title?: string) => h.span.attrs({ title, ...sx(styles.cellText) }).children(value)
	const body = (() => {
		switch (p.status) {
			case "idle":
				return [can ? run("Generate") : text("—")]
			case "waiting":
			case "streaming":
				return [
					p.result === "" ? h.span.attrs({ role: "status", "aria-label": "Generating", ...sx(styles.shimmer) }) : text(p.result),
					can &&
						h.button
							.attrs({ type: "button", "aria-label": `Stop generating ${label}`, title: "Stop", ...sx(styles.icon) })
							.on("click", InlineAiMessage.ClickedStop())
							.children(h.span.attrs({ "aria-hidden": "true" }).children("■")),
				]
			case "failed":
				return [h.span.attrs({ role: "alert", ...sx(styles.failedText) }).children(p.notice ?? "Failed"), regenerate("Try again")]
			case "refused":
				return [h.span.attrs({ title: p.notice, ...sx(styles.refusedText) }).children(p.notice ?? "Not available")]
			case "stale":
				return [
					h.span.attrs({ "aria-hidden": "true", ...sx(styles.dot) }),
					text(p.result, "Its inputs changed since it was generated"),
					h.span.attrs({ ...sx(styles.meta, styles.staleText) }).children("Inputs changed"),
					regenerate("Regenerate"),
				]
			case "edited":
				// visible, like "Inputs changed": a reason that lived only in a title never reached touch or focus
				return [text(p.result), h.span.attrs(sx(styles.meta)).children("Edited, runs skip it")]
			default:
				return [
					h.span.attrs({ "aria-label": "Generated by AI", title: "Generated by AI", ...sx(styles.cellMark) }).children("✦"),
					text(p.result, [p.generatedAt, p.prompt === undefined ? undefined : `Prompt: ${p.prompt}`].filter(Boolean).join(" · ") || undefined),
					regenerate("Regenerate"),
				]
		}
	})()
	return h.div.attrs({ "aria-label": label, "aria-busy": running(p.status) ? "true" : "false", ...sx(styles.cell) }).children(...body)
}
