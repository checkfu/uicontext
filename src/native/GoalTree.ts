import { Pressable } from "@effect/ui-native/kit/Pressable"
import type * as Native from "@effect/ui-native/Native"
import { formatNumber } from "../domain/Format.ts"
import type { GoalRow, Health, HealthRollUp } from "../domain/Goals.ts"
import { labels, localeRead } from "../locale/labels.ts"
import { goalTreeLabels } from "../locale/en/goalTree.ts"
import type { Tone } from "../variants.ts"
import { Progress } from "./Progress.ts"
import { RowSeparator } from "./Separator.ts"
import { StatusBadge } from "./StatusBadge.ts"
import { pressFeedback, themed, themeOf } from "./Theme.ts"

export type { GoalRow } from "../domain/Goals.ts"

const { t: say } = labels(goalTreeLabels)

// Goal Tree on a phone: each goal a row under its parent, with its rolled-up health, how many of its
// records are on track, its owner, its target and how much is done. With `onOpen`, a row opens the
// goal. The rules are src/domain/Goals.ts; the app writes each row.
//
//   GoalTree(h, { goals: rows, onOpen: (id) => Msg.PressedGoal({ id }) })

export interface GoalTreeOptions<M> {
	readonly goals: ReadonlyArray<GoalRow>
	/** names the list; "Goals" by default */
	readonly label?: string | undefined
	/** a row was pressed: the goal's id */
	readonly onOpen?: ((id: string) => M) | undefined
	readonly testID?: string | undefined
}

const healthTone: Readonly<Record<Health, Tone>> = { onTrack: "success", atRisk: "warning", offTrack: "danger" }

const healthText = (h: object, health: Health) =>
	health === "onTrack" ? say(h, "goalTree.health.onTrack") : health === "atRisk" ? say(h, "goalTree.health.atRisk") : say(h, "goalTree.health.offTrack")

const healthCounts = (h: object, rollUp: HealthRollUp, locale: string | undefined) => {
	const n = (count: number) => formatNumber(count, locale)
	return [
		rollUp.onTrack > 0 && say(h, "goalTree.count.onTrack", { n: n(rollUp.onTrack) }),
		rollUp.atRisk > 0 && say(h, "goalTree.count.atRisk", { n: n(rollUp.atRisk) }),
		rollUp.offTrack > 0 && say(h, "goalTree.count.offTrack", { n: n(rollUp.offTrack) }),
		rollUp.quiet > 0 && say(h, "goalTree.count.quiet", { n: n(rollUp.quiet) }),
	].filter((x) => x !== false).join(", ") || say(h, "goalTree.noReports")
}

const styles = themed((t) => ({
	list: { borderRadius: t.corner.card, borderCurve: "continuous", borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel, overflow: "hidden" },
	row: { gap: t.space.xs, paddingHorizontal: t.space.lg, paddingVertical: t.space.md },
	pressed: { backgroundColor: t.color.hover },
	line: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	name: { ...t.type.body, color: t.color.fg, fontWeight: t.weight.semibold, flexShrink: 1 },
	meta: { ...t.type.meta, color: t.color.muted, flexShrink: 1 },
	empty: { ...t.type.body, color: t.color.muted },
} as const))

export const GoalTree = <M>(h: Native.H<M>, options: GoalTreeOptions<M>) => {
	const theme = themeOf(h)
	const s = styles(theme)
	const locale = localeRead(h)?.locale
	if (options.goals.length === 0) return h.text.style(s.empty).prop("testID", options.testID).children(say(h, "goalTree.empty"))
	const onOpen = options.onOpen
	return h.view.style(s.list).prop("accessibilityLabel", options.label ?? say(h, "goalTree.label")).prop("testID", options.testID).children(...options.goals.map((goal, i) => {
		const depth = Math.min(goal.depth ?? 0, 4)
		const rollUp = goal.rollUp
		const health = rollUp?.health === undefined ? say(h, "goalTree.noReports") : healthText(h, rollUp.health)
		const meta = [goal.owner, goal.target].filter((x) => x !== undefined && x !== "").join(" · ")
		const body = [
			h.view.style(s.line).children(
				h.text.style(s.name).prop("numberOfLines", 2).children(goal.name),
				rollUp?.health !== undefined && StatusBadge(h, { tone: healthTone[rollUp.health], label: health }),
			),
			goal.summary !== undefined && h.text.style(s.meta).prop("numberOfLines", 2).children(goal.summary),
			rollUp !== undefined && h.text.style(s.meta).children(healthCounts(h, rollUp, locale)),
			meta !== "" && h.text.style(s.meta).prop("numberOfLines", 1).children(meta),
			goal.progress !== undefined && Progress(h, {
				key: `progress-${goal.id}`, value: Math.round(goal.progress.share * 100), size: "sm", hideLabel: true,
				label: say(h, "goalTree.progressOf", { name: goal.name }),
				valueText: say(h, "goalTree.done", { done: formatNumber(goal.progress.done, locale), total: formatNumber(goal.progress.total, locale) }),
			}),
		]
		const row = { ...s.row, paddingStart: theme.space.lg + depth * theme.space.lg }
		return h.view.key(goal.id).children(
			onOpen === undefined
				? h.view.style(row).prop("testID", `goal-${goal.id}`).children(...body)
				: Pressable(h, { onPress: onOpen(goal.id), props: { ...pressFeedback(s.pressed) } }).style(row).prop("role", "button")
					.prop("accessibilityLabel", [goal.name, health, goal.summary, meta].filter((x) => x !== undefined && x !== "").join(", ")).prop("testID", `goal-${goal.id}`)
					.children(...body),
			i < options.goals.length - 1 && RowSeparator(h, { inset: theme.space.lg }),
		)
	}))
}
