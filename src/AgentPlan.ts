import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Button } from "./Button.ts"
import { CopyButton } from "./CopyButton.ts"
import type { RunStatus } from "./domain/Run.ts"
import { Ring } from "./Glyph.ts"
import { spinning } from "./Loop.ts"
import { sx } from "./Sx.ts"
import { color, corner, density, font, motion, space, stroke, weight, family } from "./tokens.stylex.ts"
import { iconStroke } from "./IconStroke.ts"
import { labels, localeSource } from "./Locale.ts"
import { agentPlanLabels } from "./locale/en/agentPlan.ts"

const english = agentPlanLabels
const { t } = labels(english)
type LabelKey = keyof typeof english

// Agent Plan and Checklist: what an agent did and what it plans to do.
//
// Steps: each tool call, command or app action as a card (a native <details>, collapsed by default)
// with its input, result and duration. Checklist: a live plan the agent edits in place.

export interface Step {
	readonly id: string
	/** what ran, in words: "Searched the inbox", "Ran tests" */
	readonly title: string
	/** the domain's run status: a step is one execution */
	readonly status: RunStatus
	/** the call's input and result, already formatted (often JSON) */
	readonly input?: string | undefined
	readonly result?: string | undefined
	/** already formatted: "1.2s" */
	readonly duration?: string | undefined
	/** for a failed or refused step: what went wrong, in a sentence. Shown without opening the step. */
	readonly error?: string | undefined
}

export interface ChecklistItem {
	readonly id: string
	readonly label: string
	// A plan item is work to do, not an execution: it has no queue, no failure and no refusal, only
	// whether it has been started and finished. So it keeps its own words, not RunStatus.
	readonly status: "not-started" | "in-progress" | "done"
}

const styles = stylex.create({
	list: { display: "flex", flexDirection: "column", gap: space.xs, margin: 0, padding: 0, listStyle: "none" },
	// a quiet timeline: each step is a row with its status icon; a hairline connects the icons
	timeline: { display: "flex", flexDirection: "column", margin: 0, padding: 0, listStyle: "none" },
	step: { position: "relative" },
	connector: {
		"::before": {
			content: '""',
			position: "absolute",
			insetInlineStart: 14.5,
			top: 26,
			bottom: -6,
			width: 1,
			backgroundColor: color.line,
		},
	},
	card: { borderRadius: `calc(${corner.card} - 4px)` },
	// icon, duration and chevron sit on the first line when a long title wraps
	summary: {
		display: "flex",
		alignItems: "flex-start",
		// eslint-disable-next-line no-restricted-syntax -- the icon, duration and chevron sit on the title's first 20px line
		lineHeight: "20px",
		gap: space.md,
		minHeight: { default: 32, "@media (pointer: coarse)": density.control },
		paddingInline: space.md,
		paddingBlock: space.sm,
		boxSizing: "border-box",
		fontSize: font.sm,
		cursor: "pointer",
		listStyle: "none",
		"::-webkit-details-marker": { display: "none" },
		borderRadius: `calc(${corner.card} - 4px)`,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		transitionProperty: "background-color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	plainSummary: { cursor: "default", backgroundColor: "transparent" },
	title: { flexGrow: 1, minWidth: 0, color: color.fg, overflowWrap: "anywhere" },
	meta: { flexShrink: 0, color: color.faint, fontSize: font.xs, fontVariantNumeric: "tabular-nums" },
	failed: { color: color.danger },
	body: {
		display: "flex",
		flexDirection: "column",
		gap: space.sm,
		paddingInlineStart: 30,
		paddingInlineEnd: space.md,
		paddingTop: space.xs,
		paddingBottom: space.md,
	},
	label: { fontSize: font.xs, fontWeight: weight.medium, color: color.muted },
	// what's outside the disclosure: the error and its Retry, or an approval the step waits on
	aside: {
		display: "flex",
		flexDirection: "column",
		// stretch: a detail that sizes by its container (an Approval) has no width of its own
		alignItems: "stretch",
		gap: space.sm,
		paddingInlineStart: 30,
		paddingInlineEnd: space.md,
		paddingBottom: space.sm,
		minWidth: 0,
	},
	error: { margin: 0, fontSize: font.sm, color: color.danger, overflowWrap: "anywhere" },
	errorRow: { display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: space.md, rowGap: space.xs },
	// a running step's ring turns
	spin: {
		display: "inline-flex",
		alignSelf: "flex-start",
		marginBlockStart: 3,
		flexShrink: 0,
	},
	ringBox: { display: "inline-flex", alignItems: "center", flexShrink: 0, height: 20 },
	chevron: {
		width: 12,
		height: 12,
		marginBlockStart: space.xs,
		flexShrink: 0,
		color: color.faint,
		transitionProperty: "transform",
		transitionDuration: motion.move,
		transitionTimingFunction: motion.easeOut,
		transform: { default: "rotate(0deg)", ":dir(rtl):not([open] *)": "rotate(180deg)", [stylex.when.ancestor("[open]")]: "rotate(90deg)" },
	},
	codeHead: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.md, minHeight: 28 },
	code: {
		margin: 0,
		padding: `${space.sm} ${space.md}`,
		maxHeight: 240,
		overflow: "auto",
		overscrollBehavior: "contain",
		borderRadius: corner.control,
		backgroundColor: color.raised,
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`,
		fontFamily: family.mono,
		fontVariantLigatures: "none",
		fontSize: font.xs,
		whiteSpace: "pre-wrap",
		overflowWrap: "anywhere",
	},
	item: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		minHeight: `calc(${density.control} - 4px)`,
		fontSize: font.sm,
		color: color.fg,
	},
	done: { color: color.muted, textDecorationLine: "line-through", textDecorationColor: color.faint },
	planList: { gap: 0 },
	planItem: { minHeight: `calc(${density.control} + 8px)`, gap: space.lg, fontSize: font.base },
	planDone: { color: color.faint, transitionProperty: "color", transitionDuration: motion.slow, transitionTimingFunction: motion.ease },
	planNow: { color: color.fg, fontWeight: weight.semibold },
	planLater: { color: color.muted },
})

const stepRings = {
	succeeded: { _tag: "Ring", color: color.success, progress: 1, mark: "check", label: "agentPlan.done" },
	failed: { _tag: "Ring", color: color.danger, progress: 1, mark: "cross", label: "agentPlan.failed" },
	waiting: { _tag: "Ring", color: color.warning, progress: 0, label: "agentPlan.waitingOnAPerson" },
	running: { _tag: "Ring", color: color.info, progress: 0.5, label: "agentPlan.running" },
	queued: { _tag: "Ring", color: color.faint, progress: 0, label: "agentPlan.queued" },
	stopped: { _tag: "Ring", color: color.faint, progress: 1, label: "agentPlan.stopped" },
	skipped: { _tag: "Ring", color: color.faint, progress: 0, dashed: true, label: "agentPlan.skipped" },
	refused: { _tag: "Ring", color: color.warning, progress: 1, mark: "cross", label: "agentPlan.refused" },
} as const satisfies { readonly [S in RunStatus]: Parameters<typeof Ring>[1] }

const stepRing = (h: object, status: RunStatus) => ({ ...stepRings[status], label: t(h, stepRings[status].label) })

export interface AgentPlanOptions<M, R = never> {
	/** what the agent did, in order: each tool call, command or app action */
	readonly steps: ReadonlyArray<Step>
	/** the list's accessible name; "Steps" by default */
	readonly label?: string | undefined
	/** a failed step's Retry: the message to send, or undefined where it can't be retried */
	readonly onRetry?: (step: Step) => M | undefined
	/**
	 * What shows under a step without opening it, such as the Approval a waiting step needs before
	 * it runs. Return undefined for none.
	 */
	readonly detail?: (step: Step) => View.Input<M, R> | undefined
	/** gives the copy buttons of input and result keys of their own when several lists share a parent */
	readonly key?: string | undefined
}

/** A step's input or result, labelled, with a Copy button. */
const Payload = <M>(h: Html.H<M>, key: string, label: string, value: string) => [
	h.div.attrs(sx(styles.codeHead)).children(
		h.span.attrs(sx(styles.label)).children(label),
		CopyButton(h, { key, props: { value, label: t(h, "agentPlan.copy"), accessibleName: `Copy ${label.toLowerCase()}` } }),
	),
	h.pre.attrs({ dir: "ltr", ...sx(styles.code) }).children(value),
]

export const AgentPlan = <M, R = never>(h: Html.H<M>, options: AgentPlanOptions<M, R>) =>
	h.ol
		.attrs({ "aria-label": options.label ?? t(h, "agentPlan.steps"), ...sx(styles.timeline) })
		.children(
			...options.steps.map((step, i) => {
				const retry = step.status === "failed" ? options.onRetry?.(step) : undefined
				const detail = options.detail?.(step)
				const showsError = step.error !== undefined && step.error.trim() !== ""
				const hasPayload = step.input !== undefined || step.result !== undefined
				const prefix = `${options.key ?? options.label ?? "steps"}:${step.id}`
				return h.li
					.key(step.id)
					.attrs(sx(styles.step, i < options.steps.length - 1 && styles.connector))
					.children(
						// a step with nothing inside isn't a disclosure
						(hasPayload ? h.details : h.div)
							.attrs(sx(styles.card, stylex.defaultMarker()))
							.children(
								(hasPayload ? h.summary : h.div)
									.attrs(sx(styles.summary, !hasPayload && styles.plainSummary))
									.children(
										h.span
											.attrs(sx(step.status === "running" ? [styles.spin, spinning] : styles.ringBox))
											.children(Ring(h, stepRing(h, step.status))),
										h.span.attrs(sx(styles.title, step.status === "failed" && styles.failed)).children(step.title),
										step.duration !== undefined && h.span.attrs(sx(styles.meta)).children(step.duration),
										hasPayload &&
											h.svg
												.attrs({ viewBox: "0 0 12 12", fill: "none", "aria-hidden": "true", ...sx(styles.chevron) })
												.children(
													h.path.attrs({ d: "M4.5 2.5 8 6l-3.5 3.5", stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round", "stroke-linejoin": "round", ...sx(iconStroke.w150) }),
												),
									),
								hasPayload &&
									h.div
										.attrs(sx(styles.body))
										.children(
											step.input !== undefined && Payload(h, `${prefix}:input`, "Input", step.input),
											step.result !== undefined && Payload(h, `${prefix}:result`, "Result", step.result),
										),
							),
						(showsError || retry !== undefined || (detail !== undefined && detail !== false)) &&
							h.div.attrs(sx(styles.aside)).children(
								(showsError || retry !== undefined) &&
									h.div.attrs(sx(styles.errorRow)).children(
										showsError && h.p.attrs({ role: "alert", ...sx(styles.error) }).children(step.error),
										retry !== undefined && Button(h, { size: "sm", emphasis: "outline" }).on("click", retry).children(t(h, "agentPlan.retry")),
									),
								detail,
							),
					)
			}),
		)

export const Checklist = <M>(
	h: Html.H<M>,
	options: {
		/** the plan's items, in order, each not started, in progress or done */
		readonly items: ReadonlyArray<ChecklistItem>
		/** the list's accessible name; "Plan" by default */
		readonly label?: string | undefined
		/**
		 * "plan" reads as an assistant's live plan in a card: done items get a green check and step
		 * back, the current one an open ring and bold text, the rest a gray ring.
		 */
		readonly variant?: "list" | "plan" | undefined
		/** @deprecated Use `variant`. */
		readonly look?: "list" | "plan" | undefined
	},
) => {
	const plan = (options.variant ?? options.look) === "plan"
	return h.ul.attrs({ "aria-label": options.label ?? t(h, "agentPlan.plan"), "aria-live": "polite", ...sx(styles.list, plan && styles.planList) }).children(
		...options.items.map((item) =>
			h.li
				.key(item.id)
				.attrs({ "aria-current": plan && item.status === "in-progress" ? "step" : undefined, ...sx(styles.item, plan && styles.planItem) })
				.children(
					Ring(
						h,
						item.status === "done"
							? { _tag: "Ring", color: plan ? color.success : color.done, progress: 1, mark: "check", label: t(h, "agentPlan.done") }
							: item.status === "in-progress"
								? plan
									? { _tag: "Ring", color: color.info, progress: 0, label: t(h, "agentPlan.now") }
									: { _tag: "Ring", color: color.caution, progress: 0.5, label: t(h, "agentPlan.inProgress") }
								: { _tag: "Ring", color: plan ? color.lineStrong : color.faint, progress: 0, label: t(h, "agentPlan.notStarted") },
					),
					h.span.attrs(sx(
						item.status === "done" && (plan ? styles.planDone : styles.done),
						plan && item.status === "in-progress" && styles.planNow,
						plan && item.status === "not-started" && styles.planLater,
					)).children(item.label),
				),
		),
	)
}
