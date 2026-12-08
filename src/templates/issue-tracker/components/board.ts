import type { Property, View } from "../../../domain/Record.ts"
import { categoryOf, type WorkflowState } from "../../../domain/Workflow.ts"

// The issue board's columns and cards, the same on web and Native.

/** What a card shows: priority's icon, labels, project, estimate, due date, cycle, and the assignee in the corner. */
export const issueCard = [
	{ key: "priority", iconOnly: true }, { key: "labels" }, { key: "project" }, { key: "estimate" }, { key: "due" }, { key: "cycle", iconOnly: true },
	{ key: "assignee", at: "corner" },
] as const

const boardCache = new WeakMap<ReadonlyArray<Property>, Map<string, ReadonlyArray<Property>>>()

/**
 * A board's columns are its grouping field's choices. Leave out the ones the view's filter rules
 * out (Backlog when it shows only active work) and Triage, which has its own page.
 */
export const boardFields = (fields: ReadonlyArray<Property>, view: View, states: ReadonlyArray<WorkflowState>): ReadonlyArray<Property> => {
	const key = JSON.stringify([view.groupBy, view.filter])
	const cached = boardCache.get(fields)?.get(key)
	if (cached !== undefined) return cached
	const out = fields.map((field) => {
		if (field.key !== view.groupBy || field.options === undefined) return field
		const ruled = view.filter.match === "all" ? view.filter.conditions.filter((c) => c.key === field.key) : []
		const kept = field.options.filter((o) => !(field.key === "status" && categoryOf(states, o.value) === "triage") && ruled.every((c) => {
			const values = Array.isArray(c.value) ? c.value : [String(c.value)]
			return c.op === "is" ? values.includes(o.value) : c.op === "isNot" ? !values.includes(o.value) : true
		}))
		return { ...field, options: kept }
	})
	const byView = boardCache.get(fields) ?? new Map<string, ReadonlyArray<Property>>()
	byView.set(key, out)
	boardCache.set(fields, byView)
	return out
}
