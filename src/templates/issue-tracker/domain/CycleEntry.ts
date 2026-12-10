import type { Item } from "../../../domain/Record.ts"
import type { CycleBreakdown, CycleBreakdownRow, CycleEntry } from "../../../domain/Cycle.ts"
import { labelChoices } from "../../../domain/Labels.ts"
import type { WorkflowState } from "../../../domain/Workflow.ts"
import { type Cycle, cycleTotals, isCanceled, isDone, people, points, type Workspace } from "./Workspace.ts"
import { issueValues } from "./IssueValues.ts"
import { priorityOptions } from "./Issue.ts"

// A cycle as the kit's cycle pieces take it: its plan with its totals in points, and how it (or a
// project) splits by assignee, label and priority. Pure, for both hosts.

/** A cycle with its points in scope, under way and done. */
export const cycleEntry = (cycle: Cycle, issues: ReadonlyArray<Item>, states: ReadonlyArray<WorkflowState>): CycleEntry => {
	const { scope, started, completed } = cycleTotals(cycle, issues, states)
	return { ...cycle, totals: { scope, started, completed } }
}

const initials = (name: string) => name.split(/\s+/u).map((w) => w[0] ?? "").join("").slice(0, 2).toUpperCase()

/** The cycle's points by assignee, by label and by priority; each in the workspace's own order, empty rows dropped. */
export const cycleBreakdowns = (cycle: Cycle, issues: ReadonlyArray<Item>, workspace: Workspace): ReadonlyArray<CycleBreakdown> =>
	breakdownsOf(issues.filter((i) => issueValues(i).cycle === cycle.id), workspace, points)

/** A project's issues by assignee, by label and by priority, counted one each. */
export const projectBreakdowns = (project: string, issues: ReadonlyArray<Item>, workspace: Workspace): ReadonlyArray<CycleBreakdown> =>
	breakdownsOf(issues.filter((i) => issueValues(i).project === project), workspace, () => 1)

const breakdownsOf = (issues: ReadonlyArray<Item>, workspace: Workspace, weigh: (issue: Item) => number): ReadonlyArray<CycleBreakdown> => {
	const mine = issues.filter((i) => !isCanceled(workspace.states, i))
	const row = (id: string, label: string, has: (i: Item) => boolean, extra: Partial<CycleBreakdownRow> = {}): CycleBreakdownRow => {
		const its = mine.filter(has)
		return { id, label, ...extra, done: its.filter((i) => isDone(workspace.states, i)).reduce((n, i) => n + weigh(i), 0), total: its.reduce((n, i) => n + weigh(i), 0) }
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

