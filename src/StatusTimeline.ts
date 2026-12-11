import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { type Style, sx, visuallyHidden } from "./Sx.ts"
import { tint } from "./tints.stylex.ts"
import { color, corner, font, leading, motion, space, stroke, weight } from "./tokens.stylex.ts"

// StatusTimeline: the steps something goes through, top to bottom, each with when it happened: an
// order from placed to delivered, a deploy from build to live, an incident's updates on a status
// page. Done steps are filled, the current one is ringed (and pulses while it's working), what's
// left is hollow, and a failed step says so. The line between two done steps is solid.
//
//   StatusTimeline(h, { label: "Order 4417", steps: [{ title: "Ordered", time: "Mon 2 Dec, 09:14", state: "done" }, …] })
//
// It's an ordered list; each step's state is said in words before its title ("Done", "Now",
// "Failed"), so the dots aren't the only way to tell. Times are text the app formats in the reader's
// zone; give `datetime` for a machine-readable <time>.

export type TimelineState = "done" | "current" | "upcoming" | "failed"

export interface TimelineStep<M> {
	readonly title: string
	readonly state: TimelineState
	/** when, as the reader should see it: "Mon 2 Dec, 09:14", "4 min ago" */
	readonly time?: string | undefined
	/** the ISO time, for the <time> element */
	readonly datetime?: string | undefined
	readonly description?: string | View.Content<M> | undefined
	/** a line in the time's column, after it: "2m 14s" */
	readonly meta?: string | undefined
}

const breathe = stylex.keyframes({ "0%, 100%": { opacity: 1 }, "50%": { opacity: 0.35 } })

const styles = stylex.create({
	list: { display: "grid", margin: 0, padding: 0, listStyle: "none" },
	step: {
		position: "relative",
		display: "grid",
		gridTemplateColumns: "20px minmax(0, 1fr)",
		columnGap: space.md,
		paddingBlockEnd: space.xl,
		// the line down to the next step, from under this step's dot
		"::before": {
			content: "''",
			position: "absolute",
			insetInlineStart: 9,
			insetBlockStart: 22,
			insetBlockEnd: 2,
			inlineSize: 2,
			borderRadius: corner.pill,
			backgroundColor: color.line,
		},
	},
	last: { paddingBlockEnd: 0, "::before": { content: "none" } },
	lineDone: { "::before": { backgroundColor: color.fg } },
	dot: {
		position: "relative",
		boxSizing: "border-box",
		display: "grid",
		placeItems: "center",
		inlineSize: 20,
		blockSize: 20,
		borderRadius: corner.pill,
		borderWidth: 2,
		borderStyle: "solid",
		borderColor: color.lineStrong,
		backgroundColor: color.panel,
		color: color.panel,
	},
	done: { borderColor: color.fg, backgroundColor: color.fg },
	current: { borderColor: color.focusRing, boxShadow: `0 0 0 4px ${tint.focusRingStrong}` },
	failed: { borderColor: color.danger, backgroundColor: color.danger },
	pulse: {
		"::after": {
			content: "''",
			position: "absolute",
			inset: 3,
			borderRadius: corner.pill,
			backgroundColor: color.focusRing,
			// eslint-disable-next-line no-restricted-syntax -- reduced motion stops it through --pulse-duration below
			animationName: breathe,
			animationDuration: "var(--pulse-duration)",
			animationIterationCount: "infinite",
			animationTimingFunction: motion.ease,
		},
		// set on the mark: a pseudo-element's style can't hold conditions
		"--pulse-duration": { default: "1.6s", "@media (prefers-reduced-motion: reduce)": "0s" },
	},
	mark: { inlineSize: 10, blockSize: 10 },
	body: { display: "grid", gap: space.xxs, minInlineSize: 0, paddingBlockStart: 1 },
	head: { display: "flex", flexWrap: "wrap", alignItems: "baseline", columnGap: space.md, rowGap: space.xxs },
	title: { margin: 0, fontSize: font.base, fontWeight: weight.medium, lineHeight: leading.label, color: color.fg },
	titleUpcoming: { color: color.muted, fontWeight: weight.regular },
	titleFailed: { color: color.danger },
	time: { fontSize: font.sm, color: color.muted, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
	description: { margin: 0, fontSize: font.sm, lineHeight: leading.body, color: color.muted },
	tight: { paddingBlockEnd: space.lg },
})

const said: Readonly<Record<TimelineState, string>> = { done: "Done", current: "Now", upcoming: "Next", failed: "Failed" }

const Mark = <M>(h: Html.H<M>, state: TimelineState) =>
	state === "done"
		? h.svg.attrs({ viewBox: "0 0 10 10", "aria-hidden": "true", ...sx(styles.mark) }).children(h.path.attrs({ d: "M2 5.2l2 2 4-4.4", fill: "none", stroke: "currentColor", "stroke-width": "1.6", "stroke-linecap": "round", "stroke-linejoin": "round" }))
		: state === "failed"
			? h.svg.attrs({ viewBox: "0 0 10 10", "aria-hidden": "true", ...sx(styles.mark) }).children(h.path.attrs({ d: "M3 3l4 4M7 3L3 7", fill: "none", stroke: "currentColor", "stroke-width": "1.6", "stroke-linecap": "round" }))
			: null

export interface StatusTimelineOptions<M> {
	/** What the steps are of: "Order 4417", "Deploy to production". */
	readonly label: string
	readonly steps: ReadonlyArray<TimelineStep<M>>
	/** `compact`: less room between steps, for a side panel. */
	readonly density?: "comfortable" | "compact" | undefined
	/** @deprecated Use `density: "compact"`. */
	readonly dense?: boolean | undefined
	/** The current step pulses while it's working; off for a step that's waiting on someone. */
	readonly working?: boolean | undefined
	readonly style?: Style | undefined
}

/** The steps something goes through, top to bottom, with when each happened. */
export const StatusTimeline = <M>(h: Html.H<M>, options: StatusTimelineOptions<M>) =>
	h.ol.attrs({ "aria-label": options.label, ...sx(styles.list, options.style) }).children(
		options.steps.map((step, i) => {
			const last = i === options.steps.length - 1
			const next = options.steps[i + 1]
			return h.li
				.key(`${i}-${step.title}`)
				.attrs({ "aria-current": step.state === "current" ? "step" : undefined, ...sx(styles.step, (options.density === "compact" || options.dense === true) && styles.tight, step.state === "done" && next?.state === "done" && styles.lineDone, last && styles.last) })
				.children(
					h.span
						.attrs({ "aria-hidden": "true", ...sx(styles.dot, step.state === "done" && styles.done, step.state === "current" && styles.current, step.state === "failed" && styles.failed, step.state === "current" && options.working !== false && styles.pulse) })
						.children(Mark(h, step.state)),
					h.div.attrs(sx(styles.body)).children(
						h.div.attrs(sx(styles.head)).children(
							h.p.attrs(sx(styles.title, step.state === "upcoming" && styles.titleUpcoming, step.state === "failed" && styles.titleFailed)).children(
								h.span.attrs(sx(visuallyHidden)).children(`${said[step.state]}: `),
								step.title,
							),
							step.time === undefined ? null : h.time.attrs({ datetime: step.datetime, ...sx(styles.time) }).children(step.time),
							step.meta === undefined ? null : h.span.attrs(sx(styles.time)).children(step.meta),
						),
						step.description === undefined ? null : h.div.attrs(sx(styles.description)).children(step.description),
					),
				)
		}),
	)
