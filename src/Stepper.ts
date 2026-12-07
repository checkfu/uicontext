import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { touchArea } from "./touch.stylex.ts"
import { Schema } from "effect"
import { type Style, sx } from "./Sx.ts"
import { color, corner, font, motion, space, weight } from "./tokens.stylex.ts"
import { iconStroke } from "./IconStroke.ts"
import { labels, localeSource } from "./Locale.ts"
import { stepperLabels } from "./locale/en/stepper.ts"

const { t } = labels(stepperLabels)

// Stepper: where someone is in a flow of several steps, such as a sign-up wizard, an import or
// workspace setup. Each step is complete, current, upcoming, or has an error to fix; optional steps
// say so. Steps already reached are buttons that go back to them.
//
//   Stepper(h, { steps, current: model.step, onCurrentChange: (id) => Msg.PickedStep({ id }) })
//   Stepper(h, { steps, current: "invite", orientation: "vertical", content: (step) => panels[step.id] })
//
// Horizontal steps sit in a row and, in a narrow container, keep only the current step's title so the
// row never wraps. Vertical steps can show the current step's content under its title, as a checklist.

export const StepStatus = Schema.Literals(["complete", "current", "upcoming", "error"])
export type StepStatus = typeof StepStatus.Type

export const Step = Schema.Struct({
	id: Schema.String,
	title: Schema.String,
	/** A line under the title: what the step asks for, or what went wrong. */
	description: Schema.optional(Schema.String),
	/** Can be skipped; the title says "Optional". */
	optional: Schema.optional(Schema.Boolean),
})
export type Step = typeof Step.Type

const statusWords: Record<StepStatus, string> = { complete: "completed", current: "current step", upcoming: "not started", error: "needs attention" }

const styles = stylex.create({
	root: { containerType: "inline-size", inlineSize: "100%", minInlineSize: 0 },
	list: { display: "flex", margin: 0, padding: 0, listStyle: "none", minInlineSize: 0 },
	horizontal: { alignItems: "flex-start" },
	vertical: { flexDirection: "column" },
	item: { position: "relative", display: "flex", minInlineSize: 0 },
	itemH: { flexGrow: { default: 1, ":last-child": 0 }, flexShrink: 1, flexBasis: { default: 0, ":last-child": "auto" }, flexDirection: "column", alignItems: "flex-start", gap: space.sm },
	itemV: { gap: space.lg, paddingBlockEnd: { default: space.xl, ":last-child": 0 } },
	// the line to the next step, filled once this step is done
	lineH: {
		position: "absolute",
		insetBlockStart: 13,
		insetInlineStart: 36,
		insetInlineEnd: 8,
		blockSize: 2,
		borderRadius: corner.pill,
		backgroundColor: color.line,
	},
	lineV: {
		position: "absolute",
		insetInlineStart: 13,
		insetBlockStart: 36,
		insetBlockEnd: 6,
		inlineSize: 2,
		borderRadius: corner.pill,
		backgroundColor: color.line,
	},
	lineDone: { backgroundColor: color.accent },
	head: {
		display: "flex",
		alignItems: "flex-start",
		gap: space.md,
		padding: 0,
		borderWidth: 0,
		backgroundColor: "transparent",
		color: "inherit",
		fontFamily: "inherit",
		textAlign: "start",
		minInlineSize: 0,
		borderRadius: corner.control,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: 2,
	},
	// a finger gets 44px around a step it can go back to
	headButton: { cursor: "pointer", position: { default: null, "@media (pointer: coarse)": "relative" }, "::after": { content: touchArea.content, position: "absolute", insetInline: touchArea.reach, insetBlock: touchArea.reach }, },
	headH: { flexDirection: "column", paddingInlineEnd: space.lg },
	marker: {
		boxSizing: "border-box",
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		flexShrink: 0,
		inlineSize: 28,
		blockSize: 28,
		borderRadius: corner.pill,
		borderWidth: 1.5,
		borderStyle: "solid",
		fontSize: font.sm,
		fontWeight: weight.semibold,
		fontVariantNumeric: "tabular-nums",
		transitionProperty: "background-color, border-color, color, transform",
		transitionDuration: motion.base,
		transitionTimingFunction: motion.easeOut,
	},
	markerPress: { transform: { default: null, ":is(button:active > *)": `scale(${motion.press})` } },
	upcoming: { borderColor: color.lineStrong, color: color.muted, backgroundColor: color.panel },
	current: { borderColor: color.accent, color: color.fg, backgroundColor: color.panel, boxShadow: `0 0 0 3px color-mix(in srgb, ${color.accent} 14%, transparent)` },
	complete: { borderColor: color.accent, backgroundColor: color.accent, color: color.accentFg },
	error: { borderColor: color.danger, backgroundColor: color.danger, color: "light-dark(#ffffff, #18181b)" },
	text: { display: "grid", gap: space.xxs, minInlineSize: 0, paddingBlockStart: 4 },
	title: { fontSize: font.sm, fontWeight: weight.medium, lineHeight: 1.4, color: color.fg, overflowWrap: "anywhere" },
	titleMuted: { color: color.muted },
	titleError: { color: color.danger },
	// a narrow row keeps only the current step's words
	textNarrow: { display: { default: "grid", "@container (max-width: 520px)": "none" } },
	optional: { fontSize: font.xs, color: color.faint, fontWeight: weight.regular },
	description: { margin: 0, fontSize: font.sm, lineHeight: 1.4, color: color.muted, overflowWrap: "anywhere" },
	descriptionError: { color: color.danger },
	body: { display: "grid", gap: space.md, minInlineSize: 0, flexGrow: 1 },
	// under the title, past the marker's column so the line runs clear of it
	content: { paddingBlockStart: space.xs, paddingBlockEnd: space.xs, paddingInlineStart: 36 },
	// a narrow row shows the markers only, and the current step's words under them
	caption: {
		display: { default: "none", "@container (max-width: 520px)": "grid" },
		gap: space.xxs,
		marginBlockStart: space.md,
	},
	captionStep: { fontSize: font.xs, color: color.muted, fontVariantNumeric: "tabular-nums" },
	hidden: { position: "absolute", inlineSize: 1, blockSize: 1, overflow: "hidden", clipPath: "inset(50%)", whiteSpace: "nowrap" },
})

const Check = <M>(h: Html.H<M>) =>
	h.svg.attrs({ width: "14", height: "14", viewBox: "0 0 14 14", fill: "none", "aria-hidden": "true" })
		.children(h.path.attrs({ d: "M3 7.4l2.6 2.6L11 4.6", stroke: "currentColor", "stroke-width": "1.8", "stroke-linecap": "round", "stroke-linejoin": "round", ...sx(iconStroke.w180) }))

const Alert = <M>(h: Html.H<M>) =>
	h.svg.attrs({ width: "14", height: "14", viewBox: "0 0 14 14", fill: "none", "aria-hidden": "true" })
		.children(h.path.attrs({ d: "M7 3.5v4.2M7 10.2v.1", stroke: "currentColor", "stroke-width": "1.9", "stroke-linecap": "round", ...sx(iconStroke.w190) }))

export interface StepperOptions<M, S extends Step> {
	readonly steps: ReadonlyArray<S>
	/** The id of the step someone is on. Steps before it are complete unless `errors` names them. */
	readonly current: string
	/** Steps with something to fix: "The CSV has 3 rows without an email". */
	readonly errors?: ReadonlyArray<string>
	/** Steps finished out of order, such as optional ones after the current step. */
	readonly completed?: ReadonlyArray<string>
	/** `horizontal` for a wizard's header, `vertical` for a checklist; `horizontal` by default. */
	readonly orientation?: "horizontal" | "vertical"
	/** Go back to a step already reached (complete, or with an error). Without it the steps are plain text. */
	readonly onCurrentChange?: (id: string) => M
	/** Vertical only: what the current step shows under its title. */
	readonly content?: (step: S) => View.Content<M>
	/** Names the list; "Progress" by default. */
	readonly label?: string
	/** StyleX styles applied after the stepper's own. */
	readonly style?: Style
}

/** The status of each step, from where someone is. */
export const stepStatus = (steps: ReadonlyArray<Step>, current: string, errors: ReadonlyArray<string> = [], completed: ReadonlyArray<string> = []) => {
	const at = steps.findIndex((s) => s.id === current)
	return steps.map((step, index): StepStatus =>
		errors.includes(step.id) ? "error" : step.id === current ? "current" : index < at || completed.includes(step.id) ? "complete" : "upcoming")
}

export const Stepper = <M, S extends Step>(h: Html.H<M>, options: StepperOptions<M, S>) => {
	const vertical = options.orientation === "vertical"
	const statuses = stepStatus(options.steps, options.current, options.errors, options.completed)
	const total = options.steps.length
	return h.nav.attrs({ "aria-label": options.label ?? t(h, "stepper.progress"), ...sx(styles.root, options.style) }).children(
		h.ol.attrs(sx(styles.list, vertical ? styles.vertical : styles.horizontal)).children(
			options.steps.map((step, index) => {
				const status = statuses[index]!
				const reachable = options.onCurrentChange !== undefined && (status === "complete" || status === "error")
				const isLast = index === total - 1
				// what the step shows, in order, then where it stands
				const words = `Step ${index + 1} of ${total}: ${step.title}${step.optional === true ? " · Optional" : ""}${step.description === undefined ? "" : `, ${step.description}`}, ${statusWords[status]}`
				const marker = h.span.attrs({ "aria-hidden": "true", ...sx(styles.marker, reachable && styles.markerPress, styles[status]) }).children(
					status === "complete" ? Check(h) : status === "error" ? Alert(h) : String(index + 1),
				)
				const text = h.span.attrs({ "aria-hidden": "true", ...sx(styles.text, !vertical && styles.textNarrow) }).children(
					h.span.attrs(sx(styles.title, status === "upcoming" && styles.titleMuted, status === "error" && styles.titleError)).children(
						step.title,
						step.optional === true ? h.span.attrs(sx(styles.optional)).children(t(h, "stepper.optional")) : null,
					),
					// a word break between title and description; the grid drops it
					step.description === undefined ? null : " ",
					step.description === undefined ? null : h.span.attrs(sx(styles.description, status === "error" && styles.descriptionError)).children(step.description),
				)
				const headStyle = [styles.head, !vertical && styles.headH, reachable && styles.headButton]
				const head = reachable
					? h.button.attrs({ type: "button", "aria-label": words, ...sx(...headStyle) }).on("click", options.onCurrentChange!(step.id)).children(marker, text)
					: h.div.attrs(sx(...headStyle)).children(h.span.attrs(sx(styles.hidden)).children(words), marker, text)
				const done = status === "complete"
				return h.li
					.key(step.id)
					.attrs({ "aria-current": status === "current" ? "step" : undefined, ...sx(styles.item, vertical ? styles.itemV : styles.itemH) })
					.children(
						isLast ? null : h.span.attrs({ "aria-hidden": "true", ...sx(vertical ? styles.lineV : styles.lineH, done && styles.lineDone) }),
						vertical
							? h.div.attrs(sx(styles.body)).children(
									head,
									status === "current" && options.content !== undefined ? h.div.attrs(sx(styles.content)).children(options.content(step)) : null,
								)
							: head,
					)
			}),
		),
		vertical ? null : Caption(h, options.steps, statuses, total),
	)
}

const Caption = <M>(h: Html.H<M>, steps: ReadonlyArray<Step>, statuses: ReadonlyArray<StepStatus>, total: number) => {
	const index = Math.max(0, statuses.indexOf("current"))
	const step = steps[index]
	if (step === undefined) return null
	return h.div.attrs({ "aria-hidden": "true", ...sx(styles.caption) }).children(
		h.span.attrs(sx(styles.captionStep)).children(t(h, "stepper.stepNOfTotal", { n: index + 1, total })),
		h.span.attrs(sx(styles.title)).children(step.title, step.optional === true ? h.span.attrs(sx(styles.optional)).children(t(h, "stepper.optional")) : null),
		step.description === undefined ? null : h.span.attrs(sx(styles.description)).children(step.description),
	)
}
