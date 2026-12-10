import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { contract } from "./agent/Agent.ts"
import { buttonStyle } from "./Button.ts"
import { sx, liveRegion } from "./Sx.ts"
import { Tip } from "./Tip.ts"
import { color, corner, density, elevation, font, leading, motion, space, stroke, weight } from "./tokens.stylex.ts"
import { AiMark, Attribution } from "./Attribution.ts"
import { InlineDiff } from "./Diff.ts"
import { Prose } from "./Prose.ts"
import { Stream } from "./Stream.ts"
import { labels } from "./Locale.ts"
import { inlineAiLabels } from "./locale/en/inlineAi.ts"
import { shimmer } from "./Motion.ts"

import {
	allowed,
	discardable,
	excerpt,
	fingerprint,
	generatedText,
	InlineAiLogic,
	InlineAiMessage,
	type InlineAiModel,
	type InlineAiProps,
	keepOptions,
	retryable,
	running,
} from "./InlineAi.core.ts"

export * from "./InlineAi.core.ts"

const { t } = labels(inlineAiLabels)

// Inline AI in the browser: the rules are ./InlineAi.core.ts, shared with native; this file draws
// the prompt card and the cell, and adds the agent contract.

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
		ClickedDiscard: { description: "Throw the proposal away", enabled: (_model, props) => discardable(props) },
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
		borderRadius: corner.popover,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.overlay,
		boxShadow: elevation.menu,
		overflow: "clip",
		fontSize: font.base,
		color: color.fg,
	},
	answer: {
		paddingBlock: space.lg,
		paddingInline: space.xl,
		maxHeight: "min(50dvh, 420px)",
		overflowY: "auto",
		overscrollBehavior: "contain",
		borderBottomWidth: stroke.hairline,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
		fontSize: font.lg,
		lineHeight: leading.prose,
	},
	prompt: { display: "flex", alignItems: "center", gap: space.sm, paddingBlock: space.sm, paddingInlineStart: space.lg, paddingInlineEnd: space.sm },
	input: {
		flexGrow: 1,
		minWidth: 0,
		height: density.control,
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
		width: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": density.control },
		height: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": density.control },
		flexShrink: 0,
		padding: 0,
		borderWidth: 0,
		borderRadius: corner.pill,
		backgroundColor: { default: color.accent, ":disabled": color.selected },
		transitionProperty: "background-color, color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
		color: { default: color.accentFg, ":disabled": color.faint },
		fontSize: font.base,
		cursor: { default: "pointer", ":disabled": "default" },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
	},
	presets: {
		display: "flex",
		flexDirection: "column",
		paddingBlock: space.xs,
		borderTopWidth: stroke.hairline,
		borderTopStyle: "solid",
		borderTopColor: color.line,
	},
	presetGroup: {
		paddingInline: space.md,
		marginInline: space.xs,
		paddingTop: space.md,
		paddingBottom: space.xs,
		fontSize: font.xs,
		fontWeight: weight.medium,
		color: color.muted,
	},
	preset: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		minHeight: { default: 32, "@media (pointer: coarse)": 44 },
		marginInline: space.xs,
		paddingBlock: 0,
		paddingInline: space.md,
		borderWidth: 0,
		borderRadius: corner.tag,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover }, ":focus-visible": color.hover },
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
		borderTopWidth: stroke.hairline,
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
		textDecorationLine: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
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
		height: { default: `calc(${density.control} - 8px)`, "@media (pointer: coarse)": density.control },
		paddingInline: space.sm,
		borderWidth: stroke.control,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.control,
		backgroundColor: { default: color.panel, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		boxShadow: elevation.control,
		color: color.fg,
		fontWeight: weight.medium,
		transitionProperty: "background-color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
		fontFamily: "inherit",
		fontSize: font.sm,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	icon: {
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		flexShrink: 0,
		width: { default: 24, "@media (pointer: coarse)": density.control },
		height: { default: 24, "@media (pointer: coarse)": density.control },
		padding: 0,
		borderWidth: 0,
		borderRadius: `calc(${corner.control} - 2px)`,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		fontSize: font.sm,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	shimmer: {
		flexGrow: 1,
		height: 10,
		maxWidth: 140,
		borderRadius: corner.tag,
	},
	dot: { width: 6, height: 6, flexShrink: 0, borderRadius: corner.pill, backgroundColor: color.warning },
	staleText: { color: color.muted },
	failedText: { color: color.danger, fontSize: font.sm },
	refusedText: { color: color.faint, fontSize: font.sm, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	// a finger needs 40px
	touch: { minHeight: { default: null, "@media (pointer: coarse)": density.control } },
})

export const InlineAi = /* @__PURE__ */ Html.component(InlineAiLogic).make({
	subscriptions: ($) => [InlineAiAgent($)],
	view: (h, model) => (h.props.variant === "cell" ? cellView(h, h.props, model) : blockView(h, h.props, model)),
})

type H = Html.H<InlineAiMessage>

const blockView = (h: H, p: InlineAiProps, model: InlineAiModel) => {
	const busy = running(p.status)
	const showAnswer = busy || p.status === "proposed" || p.status === "succeeded" || ((p.status === "failed" || p.status === "refused") && p.result !== "")
	const diffable = p.original !== undefined && p.original.trim() !== "" && (p.status === "proposed" || p.status === "succeeded")
	const presets = p.presets ?? []
	const canAsk = allowed(p) && !busy && p.status !== "kept" && p.status !== "discarded"
	const showPresets = canAsk && model.draft === "" && presets.length > 0 && (p.status === "idle" || p.status === "failed")
	const keep = keepOptions(p).map((o) => (p.keepOptions !== undefined && p.keepOptions.length > 0 ? o : { ...o, label: t(h, "inlineAi.keep") }))
	let group = ""
	return h.section
		.attrs({ "aria-label": t(h, "inlineAi.aiWriting"), "aria-busy": busy ? "true" : "false", ...sx(styles.card) })
		.on(
			"keydown",
			({ key, ctrl, meta, composing }) =>
				composing
					? undefined
					: key === "Escape"
						? InlineAiMessage.PressedEscape()
						: key === "Enter" && (ctrl || meta) && p.status === "proposed"
							? InlineAiMessage.PressedKeep()
							: undefined,
			{ preventDefault: true },
		)
		.children(
			h.div.attrs({ "aria-live": "polite", ...sx(liveRegion.quiet, styles.answer) }).children(
					showAnswer ? busy
						? Stream(h, {
								status: p.status === "waiting" ? "waiting" : "streaming",
								text: p.result,
								waitingLabel: "Writing…",
								onStop: InlineAiMessage.ClickedStop(),
							})
						: diffable && model.showDiff
							? InlineDiff(h, { before: p.original ?? "", after: p.result, label: t(h, "inlineAi.proposedChanges") })
							: Prose(h, p.result) : null,
				),
			(p.status === "failed" || p.status === "refused") &&
				h.p
					.attrs({ role: "alert", ...sx(styles.notice, p.status === "refused" && styles.refused) })
					.children(p.notice ?? (p.status === "failed" ? t(h, "inlineAi.couldnTWriteThat") : t(h, "inlineAi.aiIsnTAvailable"))),
			h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.outcome) }).children((p.status === "kept" || p.status === "discarded") ? p.status === "kept" ? t(h, "inlineAi.kept") : t(h, "inlineAi.discarded") : null),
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
								"aria-label": p.status === "proposed" ? t(h, "inlineAi.tellAiWhatTo") : t(h, "inlineAi.askAi"),
								placeholder: p.placeholder ?? (p.status === "proposed" ? t(h, "inlineAi.tellAiWhatTo2") : t(h, "inlineAi.askAiToEdit")),
								...sx(styles.input),
							})
							.value(model.draft)
							.on("input", ({ value }) => InlineAiMessage.UpdatedDraft({ value })),
						h.button
							.attrs({ type: "submit", "aria-label": t(h, "inlineAi.send"), title: t(h, "inlineAi.send"), ...sx(styles.send) })
							.disabled(model.draft.trim() === "")
							.children(h.span.attrs({ "aria-hidden": "true" }).children("↑")),
					),
			showPresets &&
				h.div.attrs({ role: "group", "aria-label": t(h, "inlineAi.quickActions"), ...sx(styles.presets) }).children(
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
			(p.status === "proposed" || p.status === "failed" || p.status === "succeeded" || p.usage !== undefined || p.attribution !== undefined) &&
				p.status !== "idle" &&
				h.div.attrs(sx(styles.footer)).children(
					p.status === "proposed" &&
						allowed(p) &&
						keep.map((option, i) =>
							h.button
								.key(option.id)
								.attrs({
									type: "button",
									"aria-keyshortcuts": i === 0 ? "Control+Enter Meta+Enter" : undefined,
									title: i === 0 ? t(h, "inlineAi.labelCtrlEnter", { label: option.label }) : undefined,
									...sx(
										...buttonStyle({ size: "sm", tone: i === 0 ? "accent" : "neutral", emphasis: i === 0 ? "solid" : "ghost" }),
										styles.touch,
									),
								})
								.disabled(model.keeping === fingerprint(p.result))
								.on("click", InlineAiMessage.ClickedKeep({ option: option.id }))
								.children(option.label),
						),
					p.status === "proposed" &&
						h.button
							.attrs({ type: "button", "aria-keyshortcuts": "Escape", title: t(h, "inlineAi.discardEsc"), ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" }), styles.touch) })
							.on("click", InlineAiMessage.ClickedDiscard())
							.children(t(h, "inlineAi.discard")),
					retryable(p) &&
						h.button
							.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" }), styles.touch) })
							.on("click", InlineAiMessage.ClickedRetry())
							.children(t(h, "inlineAi.tryAgain")),
					h.span.attrs(sx(styles.spacer)),
					diffable &&
						h.button
							.attrs({ type: "button", "aria-pressed": model.showDiff ? "true" : "false", ...sx(styles.toggle) })
							.on("click", InlineAiMessage.ToggledDiff())
							.children(model.showDiff ? t(h, "inlineAi.hideChanges") : t(h, "inlineAi.showChanges")),
					p.attribution !== undefined && Attribution(h, { ...p.attribution, iconOnly: true }),
					p.generatedAt !== undefined && h.span.attrs(sx(styles.meta)).children(generatedText(p)),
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
					onOpenChange: (open) => (open ? InlineAiMessage.RequestedOpenUsageTip() : InlineAiMessage.RequestedCloseUsageTip()),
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
					p.result === "" ? h.span.attrs({ role: "status", "aria-label": t(h, "inlineAi.generating"), ...sx(shimmer, styles.shimmer) }) : text(p.result),
					can &&
						h.button
							.attrs({ type: "button", "aria-label": t(h, "inlineAi.stopGeneratingLabel", { label }), title: t(h, "inlineAi.stop"), ...sx(styles.icon) })
							.on("click", InlineAiMessage.ClickedStop())
							.children(h.span.attrs({ "aria-hidden": "true" }).children("■")),
				]
			case "failed":
				return [h.span.attrs({ role: "alert", ...sx(styles.failedText) }).children(p.notice ?? t(h, "inlineAi.failed")), regenerate("Try again")]
			case "refused":
				return [h.span.attrs({ title: p.notice, ...sx(styles.refusedText) }).children(p.notice ?? t(h, "inlineAi.notAvailable"))]
			case "stale":
				return [
					h.span.attrs({ "aria-hidden": "true", ...sx(styles.dot) }),
					text(p.result, "Its inputs changed since it was generated"),
					h.span.attrs({ ...sx(styles.meta, styles.staleText) }).children(t(h, "inlineAi.inputsChanged")),
					regenerate("Regenerate"),
				]
			case "edited":
				// visible, like "Inputs changed": a reason that lived only in a title never reached touch or focus
				return [text(p.result), h.span.attrs(sx(styles.meta)).children(t(h, "inlineAi.editedRunsSkipIt"))]
			default:
				return [
					h.span.attrs({ "aria-label": t(h, "inlineAi.generatedByAi"), title: t(h, "inlineAi.generatedByAi"), ...sx(styles.cellMark) }).children("✦"),
					text(p.result, [generatedText(p), p.prompt === undefined ? undefined : `Prompt: ${p.prompt}`].filter(Boolean).join(" · ") || undefined),
					regenerate("Regenerate"),
				]
		}
	})()
	return h.div.attrs({ "aria-label": label, "aria-busy": running(p.status) ? "true" : "false", ...sx(styles.cell) }).children(...body)
}
