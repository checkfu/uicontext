import { UiSchema } from "effect/ui"
import { Html, type Markdown } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Option, Schema } from "effect"
import { buttonStyle } from "./Button.ts"
import { CopyButton } from "./CopyButton.ts"
import type { Actor } from "./domain/Actor.ts"
import { sx } from "./Sx.ts"
import { color, corner, density, font, motion, space, stroke, weight, family } from "./tokens.stylex.ts"
import { Prose } from "./Prose.ts"
import { iconStroke } from "./IconStroke.ts"
import { labels, localeSource } from "./Locale.ts"
import { streamLabels } from "./locale/en/stream.ts"

const { t } = labels(streamLabels)

// Streaming Text: a message an agent is still writing. Before the first word it shows a quiet shimmering
// "Thinking…", never an empty row. Then the text as it arrives, a Stop button while it runs, and a
// clear end: done, stopped (and by whom), or failed (and why). The agent's reasoning, when the app
// has it, folds into "Thought for 12s" with a disclosure. Screen readers hear the end state, not
// every token.
//
//   Stream(h, { status: "streaming", text: frames.join(""), onStop: Msg.ClickedStop() })
//   Stream(h, { status: "succeeded", text, reasoning: { text: thoughts, seconds: 12 } })
//   Thinking(h)                      the shimmering label on its own
//   Reasoning(h, { seconds: 12, text: thoughts })

// A reply is a run, so it ends in RunStatus's words (succeeded, stopped, failed); "streaming" is the one
// state of its own: running, with text arriving.
export type StreamStatus = "waiting" | "streaming" | "succeeded" | "stopped" | "failed"

// a highlight sweeps across the letters, left to right, every 1.5s
const sweep = stylex.keyframes({ from: { backgroundPosition: "100% 0" }, to: { backgroundPosition: "-100% 0" } })

const styles = stylex.create({
	// minWidth: a wide code block scrolls inside itself instead of widening the reply
	message: { display: "flex", flexDirection: "column", gap: space.sm, minWidth: 0 },
	caret: {
		display: "inline-block",
		width: 6,
		height: "1em",
		marginInlineStart: 2,
		verticalAlign: "text-bottom",
		borderRadius: `calc(${corner.tag} - 5px)`,
		backgroundColor: color.fg,
		animationName: { default: stylex.keyframes({ "0%, 100%": { opacity: 1 }, "50%": { opacity: 0.2 } }), "@media (prefers-reduced-motion: reduce)": "none" },
		animationDuration: "1s",
		animationIterationCount: "infinite",
	},
	thinking: {
		display: "inline-block",
		minHeight: 24,
		lineHeight: "24px",
		fontSize: font.base,
		fontWeight: weight.medium,
		color: { default: "transparent", "@media (prefers-reduced-motion: reduce)": color.muted },
		backgroundImage: `linear-gradient(90deg, ${color.faint} 0%, ${color.faint} 35%, ${color.fg} 50%, ${color.faint} 65%, ${color.faint} 100%)`,
		backgroundSize: "200% 100%",
		backgroundClip: "text",
		WebkitBackgroundClip: "text",
		animationName: { default: sweep, "@media (prefers-reduced-motion: reduce)": "none" },
		animationDuration: "1.5s",
		animationTimingFunction: "linear",
		animationIterationCount: "infinite",
	},
	reasoning: { display: "flex", flexDirection: "column", gap: space.xs, minWidth: 0 },
	summary: {
		display: "inline-flex",
		alignItems: "center",
		gap: space.xs,
		width: "fit-content",
		minHeight: { default: 24, "@media (pointer: coarse)": density.control },
		// a finger gets the control height; the margin keeps the text where it was
		marginBlock: { default: null, "@media (pointer: coarse)": `calc((24px - ${density.control}) / 2)` },
		marginInlineStart: `calc(-1 * ${space.xs})`,
		paddingInline: space.xs,
		borderRadius: corner.tag,
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		fontSize: font.sm,
		fontWeight: weight.medium,
		cursor: "pointer",
		listStyle: "none",
		userSelect: "none",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		transitionProperty: "color",
		transitionDuration: motion.fast,
		"::-webkit-details-marker": { display: "none" },
	},
	chevron: {
		width: 12,
		height: 12,
		flexShrink: 0,
		transitionProperty: "transform",
		transitionDuration: motion.move,
		transitionTimingFunction: motion.easeOut,
		transform: { default: "rotate(0deg)", ":dir(rtl):not([open] *)": "rotate(180deg)", [stylex.when.ancestor("[open]")]: "rotate(90deg)" },
	},
	thinkingSmall: { minHeight: 0, lineHeight: "inherit", fontSize: "inherit" },
	thoughts: {
		margin: 0,
		maxHeight: "18rem",
		overflowY: "auto",
		overscrollBehavior: "contain",
		paddingInlineStart: space.lg,
		borderInlineStartWidth: 2,
		borderInlineStartStyle: "solid",
		borderInlineStartColor: color.line,
		color: color.muted,
		fontSize: font.sm,
		lineHeight: 1.6,
		whiteSpace: "pre-wrap",
	},
	footer: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.md, minHeight: 28, fontSize: font.sm, color: color.faint },
	failed: { color: color.danger },
	// a code block in a reply: the language and a copy button over the code
	code: {
		display: "flex",
		flexDirection: "column",
		minWidth: 0,
		borderRadius: corner.control,
		backgroundColor: color.raised,
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`,
		overflow: "hidden",
	},
	codeBar: {
		display: "flex",
		alignItems: "center",
		justifyContent: "space-between",
		gap: space.md,
		minHeight: 36,
		paddingInlineStart: space.lg,
		paddingInlineEnd: space.xs,
		// room around Copy, which grows to a 40px touch target on a phone
		paddingBlock: space.xs,
		borderBottomWidth: stroke.hairline,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
		color: color.muted,
		fontSize: font.xs,
		fontFamily: family.mono,
	},
	codeName: { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	codeLines: { color: color.faint },
	codeTools: { display: "flex", alignItems: "center", gap: space.xs, flexShrink: 0 },
	codeTool: {
		display: "inline-flex",
		alignItems: "center",
		height: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": density.control },
		minWidth: { default: null, "@media (pointer: coarse)": density.control },
		justifyContent: "center",
		paddingInline: space.sm,
		borderWidth: 0,
		borderRadius: `calc(${corner.control} - 2px)`,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover }, ":is([aria-pressed=true])": color.selected },
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg }, ":is([aria-pressed=true])": color.fg, ":disabled": color.faint },
		fontFamily: family.sans,
		fontSize: font.xs,
		fontWeight: weight.medium,
		cursor: { default: "pointer", ":disabled": "not-allowed" },
		transitionProperty: "background-color, color",
		transitionDuration: motion.fast,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	codeWrap: { whiteSpace: "pre-wrap", overflowWrap: "anywhere" },
	// the folded block fades out at its last shown line
	codeFolded: { maskImage: "linear-gradient(to bottom, black 70%, transparent)" },
	codeFold: {
		minHeight: { default: 32, "@media (pointer: coarse)": density.control },
		borderWidth: 0,
		borderTopWidth: stroke.hairline,
		borderTopStyle: "solid",
		borderTopColor: color.line,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.muted,
		fontFamily: "inherit",
		fontSize: font.xs,
		fontWeight: weight.medium,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: -2,
	},
	codePre: {
		margin: 0,
		paddingBlock: space.md,
		paddingInline: space.lg,
		overflowX: "auto",
		fontFamily: family.mono,
		fontVariantLigatures: "none",
		fontSize: font.sm,
		lineHeight: 1.6,
		tabSize: 2,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: -2,
	},
})

/** Code longer than this folds to its first lines, with a button to show the rest. */
export const CODE_FOLD_LINES = 30
const FOLDED_LINES = 16

const CodeBlockMessage = /* @__PURE__ */ UiSchema.TaggedEnum({ ToggledWrap: {}, ToggledFold: {}, ClickedRun: {} })

export const CodeBlockEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** the person pressed the block's run button (`runLabel`): run or preview `code` */
	RequestedRun: { code: Schema.String, language: Schema.NullOr(Schema.String) },
})

/**
 * A code block in a reply: its language and length, Wrap, Copy, and a Run or Preview button when
 * the app can run that language. Long code folds to its first lines with a button for the rest, and
 * wide lines scroll inside the block, or wrap.
 */
export const CodeBlockView = /* @__PURE__ */ Html.component({
	name: "CodeBlock",
	props: Schema.Struct({
		code: Schema.String,
		language: Schema.optional(Schema.String),
		/** the run button's label ("Run", "Preview"); no button when left out */
		runLabel: Schema.optional(Schema.String),
		/** still being written: no fold, and no run until it's whole */
		streaming: Schema.optional(Schema.Boolean),
	}),
	model: Schema.Struct({ wrap: Schema.Boolean, unfolded: Schema.Boolean }),
	message: CodeBlockMessage,
	events: CodeBlockEvents,
	reads: { locale: localeSource },
}).make({
	init: () => ({ wrap: false, unfolded: false }),
	update: {
		ToggledWrap: ($) => $.evolve({ wrap: (wrap) => !wrap }),
		ToggledFold: ($) => $.evolve({ unfolded: (unfolded) => !unfolded }),
		ClickedRun: ($) =>
			$.props.streaming === true ? $.model : $.emit(CodeBlockEvents.RequestedRun({ code: $.props.code, language: $.props.language ?? null })),
	},
	view: (h, model) => {
		const { code, language, runLabel } = h.props
		const lines = code.split("\n")
		const foldable = lines.length > CODE_FOLD_LINES && h.props.streaming !== true
		const folded = foldable && !model.unfolded
		const shown = folded ? lines.slice(0, FOLDED_LINES).join("\n") : code
		const name = language ?? "code"
		return h.figure.attrs({ "aria-label": language === undefined ? t(h, "stream.code") : t(h, "stream.languageCode", { language }), ...sx(styles.code) }).children(
			h.figcaption.attrs(sx(styles.codeBar)).children(
				h.span.attrs(sx(styles.codeName)).children(
					name,
					lines.length > 1 && h.span.attrs(sx(styles.codeLines)).children(t(h, "stream.tolocalestringLines", { toLocaleString: lines.length.toLocaleString("en-US") })),
				),
				h.span.attrs(sx(styles.codeTools)).children(
					h.button
						.attrs({ type: "button", "aria-pressed": model.wrap ? "true" : "false", title: model.wrap ? t(h, "stream.scrollLongLines") : t(h, "stream.wrapLongLines"), ...sx(styles.codeTool) })
						.on("click", CodeBlockMessage.ToggledWrap())
						.children(t(h, "stream.wrap")),
					runLabel !== undefined &&
						h.button
							.attrs({ type: "button", "aria-label": `${runLabel} ${name}`, ...sx(styles.codeTool) })
							.disabled(h.props.streaming === true)
							.on("click", CodeBlockMessage.ClickedRun())
							.children(runLabel),
					CopyButton(h, { props: { value: code, label: t(h, "stream.copy"), accessibleName: language === undefined ? "Copy code" : `Copy ${language} code` } }),
				),
			),
			h.pre.attrs({ dir: "ltr", tabindex: "0", role: "region", "aria-label": t(h, "stream.nameCode", { name }), ...sx(styles.codePre, model.wrap && styles.codeWrap, folded && styles.codeFolded) })
				.children(h.code.attrs({ "data-language": language }).children(shown)),
			foldable &&
				h.button
					.attrs({ type: "button", "aria-expanded": folded ? "false" : "true", ...sx(styles.codeFold) })
					.on("click", CodeBlockMessage.ToggledFold())
					.children(folded ? t(h, "stream.showAllTolocalestringLines", { toLocaleString: lines.length.toLocaleString("en-US") }) : t(h, "stream.showLess")),
		)
	},
})

export interface CodeBlockOptions<M> {
	/** tells several on one page apart */
	readonly key: string
	readonly code: string
	readonly language?: string | undefined
	/** still being written */
	readonly streaming?: boolean | undefined
	/** a Run or Preview button for this code: its label, and the message it sends */
	readonly run?: { readonly label: string; readonly message: M } | undefined
}

/** A code block with its language, Wrap, Copy and an optional Run; `key` tells several on one page apart. */
export const CodeBlock = <M>(h: Html.H<M>, options: CodeBlockOptions<M>) =>
	CodeBlockView(h, {
		key: options.key,
		props: {
			code: options.code,
			...(options.language === undefined ? {} : { language: options.language }),
			...(options.run === undefined ? {} : { runLabel: options.run.label }),
			...(options.streaming === true ? { streaming: true } : {}),
		},
		onEmit: { RequestedRun: () => options.run?.message },
	})

export interface ReplyViewOptions<M> {
	/** the text is still arriving: code blocks stay unfolded */
	readonly streaming?: boolean | undefined
	/** a Run or Preview button for code the app can run: its label and message, or undefined for none */
	readonly run?: ((code: string, language: string | undefined) => { readonly label: string; readonly message: M } | undefined) | undefined
}

/**
 * Markdown views for a reply: code blocks get their language, Wrap, Copy and, with `run`, a Run or
 * Preview button. `key` names the message, so the blocks of different messages never share a key.
 */
export const replyViews = <M>(key: string, options: ReplyViewOptions<M> = {}): Partial<Markdown.Views<M>> => ({
	CodeBlock: (h, block, index) => {
		const language = Option.getOrUndefined(block.language)
		return CodeBlock(h, { key: `${key}:code:${index}`, code: block.value, language, streaming: options.streaming, run: options.run?.(block.value, language) })
	},
})

/**
 * Text as it streams in, closed where Markdown would otherwise jump: an open code fence is closed,
 * so the code shows as code from its first line instead of as a paragraph that turns into code when
 * the fence ends.
 */
export const settleStreaming = (text: string) => {
	const fences = text.split("\n").filter((line) => /^\s{0,3}(```|~~~)/.test(line)).length
	return fences % 2 === 1 ? `${text}\n\`\`\`` : text
}

/** "Thinking…" with a light sweeping across it: an agent is working and has nothing to show yet. */
export const Thinking = <M>(h: Html.H<M>, label = "Thinking…") =>
	h.span.attrs({ role: "status", ...sx(styles.thinking) }).children(label)

/** How long an agent thought, for the disclosure's label: "Thought for 12s", "Thought for 1m 5s". */
export { thoughtFor } from "./Conversation.core.ts"
import { thoughtFor } from "./Conversation.core.ts"

export interface ReasoningOptions {
	/** still thinking: the shimmering label instead of the disclosure */
	readonly thinking?: boolean | undefined
	/** how long it thought, once done */
	readonly seconds?: number | undefined
	/** the reasoning itself, shown when the disclosure opens; untrusted model text */
	readonly text?: string | undefined
}

/**
 * An agent's reasoning: "Thinking…" while it thinks, then "Thought for Ns", collapsed, to open. With
 * `text` while it still thinks, the disclosure opens on the thoughts as they arrive.
 */
export const Reasoning = <M>(h: Html.H<M>, options: ReasoningOptions) => {
	const thinking = options.thinking === true
	const text = options.text?.trim() ?? ""
	if (thinking && text === "") return h.div.attrs(sx(styles.reasoning)).children(Thinking(h))
	const label = options.seconds === undefined ? "Thought" : thoughtFor(options.seconds)
	const chevron = h.svg.attrs({ viewBox: "0 0 12 12", fill: "none", "aria-hidden": "true", ...sx(styles.chevron) })
		.children(h.path.attrs({ d: "M4.5 2.5 8 6l-3.5 3.5", stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round", "stroke-linejoin": "round", ...sx(iconStroke.w150) }))
	return text === ""
		? h.div.attrs(sx(styles.reasoning)).children(h.span.attrs(sx(styles.summary)).children(label))
		: h.details.attrs(sx(styles.reasoning, stylex.defaultMarker())).children(
			h.summary.attrs({ "aria-busy": thinking ? "true" : undefined, ...sx(styles.summary) }).children(
				thinking ? h.span.attrs(sx(styles.thinking, styles.thinkingSmall)).children(t(h, "stream.thinking")) : label,
				chevron,
			),
			h.p.attrs(sx(styles.thoughts)).children(text),
		)
}

export interface StreamOptions<M> {
	/** waiting for the first words, streaming, or ended: succeeded, stopped or failed */
	readonly status: StreamStatus
	/** everything received so far */
	readonly text: string
	/** shown while nothing has arrived yet; "Thinking…" when left out */
	readonly waitingLabel?: string
	/** the agent's reasoning: shown as "Thought for Ns" above the reply once text arrives */
	readonly reasoning?: { readonly text?: string | undefined; readonly seconds?: number | undefined } | undefined
	/** for "stopped": who stopped it */
	readonly stoppedBy?: Actor
	/** for "failed": why, in a sentence */
	readonly failure?: string
	/** send to stop it; omit when this person can't stop it */
	readonly onStop?: M
	/** send to try again once it failed or was stopped; omit when it can't be retried */
	readonly onRetry?: M
	/** tells this reply's code blocks apart from other replies' on the page: the message id */
	readonly key?: string
}

export const Stream = <M>(h: Html.H<M>, options: StreamOptions<M>) => {
	const running = options.status === "waiting" || options.status === "streaming"
	const empty = options.text.trim() === ""
	const end =
		options.status === "stopped"
			? `Stopped${options.stoppedBy === undefined ? "" : ` by ${options.stoppedBy.name}`}`
			: options.status === "failed"
				? `Failed${options.failure === undefined ? "" : `: ${options.failure}`}`
				: null
	return h.div.attrs({ "aria-busy": running ? "true" : "false", ...sx(styles.message) }).children(
		empty && running
			? Thinking(h, options.waitingLabel ?? "Thinking…")
			: [
				options.reasoning !== undefined && Reasoning(h, options.reasoning),
				!empty &&
					Prose(h, running ? settleStreaming(options.text) : options.text, {
						views: replyViews(options.key ?? "stream"),
					}),
			],
		// the end state is announced once; the words as they arrive are not
		h.div.attrs(sx(styles.footer)).children(
			options.status === "streaming" &&
				!empty &&
				h.span.attrs({ "aria-hidden": "true" }).children(t(h, "stream.writing"), h.span.attrs(sx(styles.caret))),
			h.span.attrs({ role: "status", ...sx(options.status === "failed" && styles.failed) }).children(end ?? ""),
			running &&
				options.onStop !== undefined &&
				h.button
					.key("stop")
					.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "outline" })) })
					.on("click", options.onStop)
					.children(t(h, "stream.stop")),
			!running &&
				options.status !== "succeeded" &&
				options.onRetry !== undefined &&
				h.button
					.key("retry")
					.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "outline" })) })
					.on("click", options.onRetry)
					.children(t(h, "stream.retry")),
		),
	)
}
