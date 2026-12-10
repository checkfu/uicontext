import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { ProgressList } from "../../../WorkRail.ts"
import { sx } from "../../../Sx.ts"
import { color, corner, font, motion, space, stroke, weight } from "../../../tokens.stylex.ts"
import type { Todo } from "../domain/Workspace.ts"

// The agent's own plan for its turn, pinned above the composer: open while the agent works, the
// item under way highlighted and the finished ones struck; once the turn ends it folds to
// "3 of 4 done", and opens again on a click.

const fine = "@media (hover: hover) and (pointer: fine)"
const coarse = "@media (pointer: coarse)"

const styles = stylex.create({
	plan: { flexShrink: 0, borderRadius: corner.card, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, backgroundColor: color.panel, overflow: "clip" },
	summary: {
		display: "flex", alignItems: "center", gap: space.sm, minBlockSize: { default: 32, [coarse]: 44 }, paddingInline: space.md, listStyle: "none", cursor: "pointer",
		fontSize: font.sm, color: color.fg,
		backgroundColor: { default: "transparent", [fine]: { default: "transparent", ":hover": color.hover } },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: `calc(-1 * ${stroke.focusGap})`,
		"::-webkit-details-marker": { display: "none" },
	},
	title: { fontWeight: weight.semibold },
	count: { color: color.faint, fontVariantNumeric: "tabular-nums" },
	now: { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: color.muted },
	spacer: { flexGrow: 1 },
	chevron: { display: "grid", color: color.faint, transitionProperty: "transform", transitionDuration: motion.base, transitionTimingFunction: motion.easeOut },
	chevronOpen: { transform: "rotate(180deg)" },
	body: { maxBlockSize: "11rem", overflowY: "auto", overscrollBehavior: "contain", paddingInline: space.md, paddingBottom: space.sm },
})

export const plainTodo = (text: string) => text.replaceAll("`", "")

export const TurnPlan = <M>(h: Html.H<M>, options: {
	readonly todos: ReadonlyArray<Todo>
	readonly open: boolean
	readonly onToggle: (open: boolean) => M
}) => {
	const done = options.todos.filter((t) => t.status === "done").length
	const active = options.todos.find((t) => t.status === "active")
	return h.details.key("plan").attrs({ "aria-label": "The agent’s plan", ...sx(styles.plan) }).open(options.open)
		.on("toggle", ({ open }) => (open === options.open ? undefined : options.onToggle(open)))
		.children(
			h.summary.attrs(sx(styles.summary)).children(
				h.span.attrs(sx(styles.title)).children("Plan"),
				h.span.attrs(sx(styles.count)).children(`${done} of ${options.todos.length} done`),
				!options.open && active !== undefined && h.span.attrs(sx(styles.now)).children(`· ${plainTodo(active.text)}`),
				h.span.attrs(sx(styles.spacer)),
				h.span.attrs({ "aria-hidden": "true", ...sx(styles.chevron, options.open && styles.chevronOpen) }).children(
					h.svg.attrs({ width: "14", height: "14", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.8", "stroke-linecap": "round", "stroke-linejoin": "round" }).children(h.path.attr("d", "m6 15 6-6 6 6")),
				),
			),
			h.div.attrs(sx(styles.body)).children(ProgressList(h, options.todos.map((t, i) => ({
				id: `${i}`, label: plainTodo(t.text), status: t.status === "done" ? "done" as const : t.status === "active" ? "in-progress" as const : "not-started" as const,
			})), "Plan items")),
		)
}
