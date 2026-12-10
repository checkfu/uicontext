import type { Html } from "effect/ui/html"
import { BurnChart } from "../../../charts/Burn.ts"
import type { Item } from "../../../domain/Record.ts"
import type { CycleBreakdown, CycleBreakdownRow, CycleEntry } from "../../../domain/Cycle.ts"
import { labelChoices } from "../../../domain/Labels.ts"
import { burnUp, type Cycle, cycleName, cycleTotals, isCanceled, isDone, people, points, type Workspace } from "../domain/Workspace.ts"
import { issueValues } from "../domain/IssueValues.ts"
import { priorityOptions } from "../domain/Issue.ts"
import type { WorkflowState } from "../../../domain/Workflow.ts"
import { localeOf } from "../../../Locale.ts"

// A cycle as the kit's cycle pieces take it: its plan with its totals in points, and how it splits
// by assignee, label and priority. The cycles list opens the current one into its burn-up.

/** A cycle with its points in scope, under way and done. */
export const cycleEntry = (cycle: Cycle, issues: ReadonlyArray<Item>, states: ReadonlyArray<WorkflowState>): CycleEntry => {
	const { scope, started, completed } = cycleTotals(cycle, issues, states)
	return { ...cycle, totals: { scope, started, completed } }
}

const initials = (name: string) => name.split(/\s+/u).map((w) => w[0] ?? "").join("").slice(0, 2).toUpperCase()

/** The cycle's points by assignee, by label and by priority; each in the workspace's own order, empty rows dropped. */
export const cycleBreakdowns = (cycle: Cycle, issues: ReadonlyArray<Item>, workspace: Workspace): ReadonlyArray<CycleBreakdown> => {
	const mine = issues.filter((i) => issueValues(i).cycle === cycle.id && !isCanceled(workspace.states, i))
	const row = (id: string, label: string, has: (i: Item) => boolean, extra: Partial<CycleBreakdownRow> = {}): CycleBreakdownRow => {
		const its = mine.filter(has)
		return { id, label, ...extra, done: its.filter((i) => isDone(workspace.states, i)).reduce((n, i) => n + points(i), 0), total: its.reduce((n, i) => n + points(i), 0) }
	}
	const filled = (rows: ReadonlyArray<CycleBreakdownRow>) => rows.filter((r) => r.total > 0)
	const valueOf = (i: Item, key: string) => i.values[key]
	const labelsOf = (i: Item) => {
		const v = valueOf(i, "labels")
		return Array.isArray(v) ? v : []
	}
	return [
		{ id: "assignee", label: "Assignees", rows: filled([
			...people.map((p) => row(p.id, p.name, (i) => valueOf(i, "assignee") === p.id, { mark: initials(p.name) })),
			row("none", "Unassigned", (i) => valueOf(i, "assignee") == null),
		]) },
		{ id: "label", label: "Labels", rows: filled(labelChoices(workspace.labels).map((l) => row(l.value, l.label, (i) => labelsOf(i).includes(l.value), { mark: "●", ...(l.tone === undefined ? {} : { color: l.tone }) }))) },
		{ id: "priority", label: "Priority", rows: filled([
			...priorityOptions.map((p) => row(p.value, p.label, (i) => valueOf(i, "priority") === p.value)),
			row("none", "No priority", (i) => valueOf(i, "priority") == null),
		]) },
	]
}

/** The cycle's burn-up: scope, done and left, the forecast in words, and the chart. */
export const CycleProgress = <M>(h: Html.H<M>, options: { readonly cycle: Cycle; readonly issues: ReadonlyArray<Item>; readonly states: ReadonlyArray<WorkflowState>; readonly now: string; readonly height?: number }) =>
	BurnChart(h, {
		key: `burnup:${options.cycle.id}`,
		label: cycleName(options.cycle),
		start: options.cycle.start,
		end: options.cycle.end,
		days: burnUp(options.cycle, options.issues, options.now, options.states),
		height: options.height ?? 220,
		locale: localeOf(h, undefined) ?? "en-US",
	})
