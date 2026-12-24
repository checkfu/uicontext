import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import type { GoalRow, Health, HealthRollUp } from "./domain/Goals.ts"
import { formatNumber } from "./domain/Format.ts"
import { labels, localeOf } from "./Locale.ts"
import { goalTreeLabels } from "./locale/en/goalTree.ts"
import { Progress } from "./Progress.ts"
import { StatusBadge } from "./StatusBadge.ts"
import { sx } from "./Sx.ts"
import { color, corner, font, motion, space, stroke, weight } from "./tokens.stylex.ts"
import type { Tone } from "./variants.ts"

export {
	childGoals, Goal, goalHealth, type GoalRow, goalProgress, goalRecords, goalTree, Health, type HealthRollUp, healthOrder, type ParentProblem, parentProblem, worstHealth,
} from "./domain/Goals.ts"

const { t } = labels(goalTreeLabels)

// Goal Tree: goals above the work, each under its parent, with its health rolled up from its records
// (the worst wins), how many are on track, its owner, its target and how much is done. The rules are
// in src/domain/Goals.ts: `goalTree` gives the order and depth, `goalHealth` and `goalProgress` the
// numbers; the app writes the rest of each row.
//
//   GoalTree(h, { goals: goalTree(goals).map(({ goal, depth }) => ({ id: goal.id, name: goal.name, depth, rollUp: goalHealth(goal, healthOf, goals) })) })

export interface GoalTreeOptions {
	readonly goals: ReadonlyArray<GoalRow>
	/** names the list; "Goals" by default */
	readonly label?: string | undefined
}

export const healthTone: Readonly<Record<Health, Tone>> = { onTrack: "success", atRisk: "warning", offTrack: "danger" }

/** "On track" in the reader's language. */
export const healthText = (h: object, health: Health) =>
	health === "onTrack" ? t(h, "goalTree.health.onTrack") : health === "atRisk" ? t(h, "goalTree.health.atRisk") : t(h, "goalTree.health.offTrack")

/** "2 on track, 1 at risk", or "No reports yet". */
export const healthCounts = (h: object, rollUp: Pick<HealthRollUp, "onTrack" | "atRisk" | "offTrack" | "quiet">, locale?: string) => {
	const n = (count: number) => formatNumber(count, locale)
	return [
		rollUp.onTrack > 0 && t(h, "goalTree.count.onTrack", { n: n(rollUp.onTrack) }),
		rollUp.atRisk > 0 && t(h, "goalTree.count.atRisk", { n: n(rollUp.atRisk) }),
		rollUp.offTrack > 0 && t(h, "goalTree.count.offTrack", { n: n(rollUp.offTrack) }),
		rollUp.quiet > 0 && t(h, "goalTree.count.quiet", { n: n(rollUp.quiet) }),
	].filter((x) => x !== false).join(", ") || t(h, "goalTree.noReports")
}

const narrow = "@container (max-width: 720px)"
const columns = "minmax(0, 2.2fr) minmax(150px, 1fr) 140px 110px minmax(110px, 1fr)"

const styles = stylex.create({
	// a size container takes no width from its content, so it fills the space it's given
	root: { containerType: "inline-size", inlineSize: "100%", minWidth: 0 },
	head: { display: { default: "grid", [narrow]: "none" }, gridTemplateColumns: columns, gap: space.lg, paddingInline: space.md, paddingBlock: space.sm, color: color.faint, fontSize: font.xs, fontWeight: weight.medium },
	list: { display: "grid", margin: 0, padding: 0, listStyle: "none", borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderTopColor: color.line },
	row: {
		display: "grid", gridTemplateColumns: { default: columns, [narrow]: "minmax(0, 1fr) auto" },
		alignItems: "center", gap: { default: space.lg, [narrow]: space.sm }, paddingInline: space.md, paddingBlock: space.md,
		borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		transitionProperty: "background-color", transitionDuration: motion.fast, transitionTimingFunction: motion.ease,
	},
	name: { display: "grid", gap: space.xxs, minWidth: 0 },
	nested: (depth: number) => ({ paddingInlineStart: `calc(${depth} * 20px)` }),
	title: {
		minWidth: 0, justifySelf: "start", maxWidth: "100%", color: color.fg, fontWeight: weight.semibold, fontSize: font.sm, textDecoration: "none",
		overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", borderRadius: `calc(${corner.control} - 2px)`,
		textDecorationLine: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } }, textUnderlineOffset: 3,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	line: { minWidth: 0, color: color.muted, fontSize: font.xs, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	health: { display: "grid", justifyItems: "start", gap: space.xxs, minWidth: 0 },
	cell: { minWidth: 0, color: color.muted, fontSize: font.sm, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	wide: { display: { default: "block", [narrow]: "none" } },
	empty: { margin: 0, color: color.muted, fontSize: font.sm },
})

export const GoalTree = <M>(h: Html.H<M>, options: GoalTreeOptions) => {
	const locale = localeOf(h, undefined)
	const label = options.label ?? t(h, "goalTree.label")
	if (options.goals.length === 0) return h.p.attrs(sx(styles.empty)).children(t(h, "goalTree.empty"))
	return h.div.attrs(sx(styles.root)).children(
		h.div.attrs({ "aria-hidden": "true", ...sx(styles.head) }).children(
			h.span.children(t(h, "goalTree.name")), h.span.children(t(h, "goalTree.health")), h.span.children(t(h, "goalTree.owner")),
			h.span.children(t(h, "goalTree.target")), h.span.children(t(h, "goalTree.progress")),
		),
		h.ul.attrs({ "aria-label": label, ...sx(styles.list) }).children(...options.goals.map((goal) => {
			const depth = Math.min(goal.depth ?? 0, 4)
			const rollUp = goal.rollUp
			return h.li.key(goal.id).attrs({ "aria-level": String(depth + 1), ...sx(styles.row) }).children(
				h.div.attrs(sx(styles.name, depth > 0 && styles.nested(depth))).children(
					goal.href === undefined
						? h.span.attrs({ dir: "auto", ...sx(styles.title) }).children(goal.name)
						: h.a.attrs({ href: goal.href, dir: "auto", ...sx(styles.title) }).children(goal.name),
					goal.summary !== undefined && h.span.attrs({ dir: "auto", ...sx(styles.line) }).children(goal.summary),
				),
				h.div.attrs(sx(styles.health)).children(
					rollUp?.health === undefined ? h.span.attrs(sx(styles.line)).children(t(h, "goalTree.noReports")) : StatusBadge(h, { tone: healthTone[rollUp.health], label: healthText(h, rollUp.health) }),
					rollUp !== undefined && rollUp.health !== undefined && h.span.attrs(sx(styles.line, styles.wide)).children(healthCounts(h, rollUp, locale)),
				),
				h.span.attrs(sx(styles.cell, styles.wide)).children(goal.owner ?? ""),
				h.span.attrs(sx(styles.cell, styles.wide)).children(goal.target ?? ""),
				h.div.attrs(sx(styles.wide)).children(goal.progress === undefined ? null : Progress(h, {
					key: `goal-progress:${goal.id}`, value: Math.round(goal.progress.share * 100), size: "sm", hideLabel: true,
					label: t(h, "goalTree.progressOf", { name: goal.name }),
					valueText: t(h, "goalTree.done", { done: formatNumber(goal.progress.done, locale), total: formatNumber(goal.progress.total, locale) }),
				})),
			)
		})),
	)
}
