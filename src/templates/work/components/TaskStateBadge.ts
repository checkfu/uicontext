import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { sx } from "../../../Sx.ts"
import { color, corner, font, space, weight, motion } from "../../../tokens.stylex.ts"
import type { TaskState } from "../domain/Work.ts"

// Where a task stands, in a word: Planning, Working, Needs you, Done or Stopped. A dot in the
// sidebar, a pill beside the task's title.

export const stateWords: Record<TaskState, string> = { planning: "Planning", working: "Working", waiting: "Needs you", done: "Done", stopped: "Stopped" }

const narrow = "@container (max-width: 520px)"
const pulse = stylex.keyframes({ "50%": { opacity: 0.35 } })

const styles = stylex.create({
	badge: { display: "inline-flex", alignItems: "center", gap: space.sm, flexShrink: 0, height: 22, paddingInline: space.md, borderRadius: corner.pill,
		backgroundColor: color.selected, color: color.muted, fontSize: font.xs, fontWeight: weight.medium, whiteSpace: "nowrap" },
	dot: { width: 7, height: 7, flexShrink: 0, borderRadius: corner.pill, backgroundColor: color.faint },
	working: { backgroundColor: color.info, animationName: { default: pulse, "@media (prefers-reduced-motion: reduce)": "none" }, animationDuration: motion.pulse, animationIterationCount: "infinite" },
	planning: { backgroundColor: color.info },
	waiting: { backgroundColor: color.warning },
	done: { backgroundColor: color.success },
	stopped: { backgroundColor: color.faint },
	waitingText: { color: color.warning },
	// on a narrow header the dot says it; the word is for screen readers
	word: {
		position: { default: "static", [narrow]: "absolute" }, width: { default: "auto", [narrow]: 1 }, height: { default: "auto", [narrow]: 1 },
		overflow: { default: "visible", [narrow]: "hidden" }, clipPath: { default: "none", [narrow]: "inset(50%)" }, whiteSpace: "nowrap",
	},
	narrowBadge: { paddingInline: { default: space.md, [narrow]: space.sm } },
})

/** The state's dot alone, for a row. */
export const StateDot = <M>(h: Html.H<M>, state: TaskState) =>
	h.span.attrs({ role: "img", "aria-label": stateWords[state], ...sx(styles.dot, styles[state]) })

/** The state as a pill. */
export const TaskStateBadge = <M>(h: Html.H<M>, state: TaskState) =>
	h.span.attrs(sx(styles.badge, styles.narrowBadge, state === "waiting" && styles.waitingText)).children(
		h.span.attrs({ "aria-hidden": "true", ...sx(styles.dot, styles[state]) }),
		h.span.attrs(sx(styles.word)).children(stateWords[state]),
	)
