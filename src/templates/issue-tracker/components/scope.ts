import { UiSchema } from "effect/ui"
import { Schema } from "effect"
import { Change } from "../../../domain/EditHistory.ts"
import { type Item, type Property, Value, type View } from "../../../domain/Record.ts"
import { filterItems, groupItems, sortItems } from "../../../domain/RecordQuery.ts"
import type { IssueScope } from "../routes.ts"
import type { WorkflowState } from "../../../domain/Workflow.ts"
import { issueValues } from "../domain/IssueValues.ts"
import { inTriage } from "../domain/Workspace.ts"

// What every page shares with the root: the requests a page can't serve itself (a new issue, the
// shortcut sheet) and the issues a list page shows, in the order it shows them.

/** What a page asks of the root. Every page that runs the command menu emits these. */
/** What a new issue starts with besides its values: a title, and a description in Markdown. */
export const NewIssueText = Schema.Struct({ title: Schema.String, description: Schema.String })
export type NewIssueText = typeof NewIssueText.Type

export const PageEvents = UiSchema.TaggedEnum({
	/** start a new issue with these values: the group a + was in, the cycle or project on screen */
	RequestedCreate: { values: Schema.Record(Schema.String, Value), text: Schema.optional(NewIssueText) },
	/** show the keyboard shortcuts */
	RequestedShortcuts: {},
	/** issues changed by one gesture, read before the change landed, and the toast that says so: the root keeps them for Undo */
	Changed: { change: Change, toast: Schema.String },
})

/** The id of the toast that says what a change did, by the change's first request. */
export const changeToast = (request: string) => `issues-changed:${request}`
export type PageEvents = typeof PageEvents.Type

/** The issues a scope holds: never the ones waiting in triage, which have a page of their own. */
export const scopeIssues = (issues: ReadonlyArray<Item>, scope: IssueScope, states: ReadonlyArray<WorkflowState>): ReadonlyArray<Item> =>
	issues.filter((i) => !inTriage(states, i) && (scope._tag !== "Team" || issueValues(i).team === scope.team))

/** The issues in the order a view shows them: filtered, sorted, then by group and sub-group. */
export const viewOrder = (issues: ReadonlyArray<Item>, view: View, fields: ReadonlyArray<Property>, locale = "en-US"): ReadonlyArray<Item> => {
	const sorted = sortItems(filterItems(issues, view.filter, fields), fields, view.sort, locale)
	const group = view.groupBy === null ? undefined : fields.find((f) => f.key === view.groupBy)
	if (group === undefined || view.layout === "timeline") return sorted
	const sub = view.subGroupBy == null ? undefined : fields.find((f) => f.key === view.subGroupBy)
	return groupItems(sorted, group, {}).flatMap((g) => (sub === undefined ? g.items : groupItems(g.items, sub, {}).flatMap((s) => s.items)))
}
