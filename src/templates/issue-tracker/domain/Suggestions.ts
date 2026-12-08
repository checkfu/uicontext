import { Query } from "effect/ui"
import { Schema } from "effect"
import type { Item } from "../../../domain/Record.ts"
import { SuggestStatus, SuggestValue } from "../../../Suggest.core.ts"
import { labelOptions, personOptions } from "./Issue.ts"
import type { WorkflowState } from "../../../domain/Workflow.ts"
import { issueValues } from "./IssueValues.ts"
import { inTriage } from "./Workspace.ts"

// Triage suggestions: for an issue waiting in triage, what a model proposes for its fields (an
// assignee, a label, a priority) and whether it duplicates an issue the team already has, each with
// its reason. A suggestion never overwrites a value a person set: it waits until someone accepts or
// dismisses it. Your backend runs the model; the sample service guesses with `suggestFor` below.

export const TriageSuggestion = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	issue: Schema.String,
	/** the issue value it sets: assignee, labels, priority, or duplicateOf (which merges in triage) */
	key: Schema.Literals(["assignee", "labels", "priority", "duplicateOf"]),
	/** the property in words: "Assignee" */
	field: Schema.String,
	value: SuggestValue,
	status: SuggestStatus,
	reason: Schema.String,
})
export type TriageSuggestion = typeof TriageSuggestion.Type

export const SuggestionsTag = Query.Tag("issue-tracker/suggestions")

/** What made the suggestions, as the chips credit it. */
export const SUGGESTER = "Triage"

const STOP = new Set(["the", "a", "an", "of", "in", "on", "for", "to", "after", "and", "or", "is", "it", "with", "when", "our", "doesn't", "don't", "can't", "does", "not", "get"])
/** A word without its plural: "retries" and "retry" are the same word. */
const stem = (w: string) => (w.endsWith("ies") ? `${w.slice(0, -3)}y` : w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w)
const words = (title: string) => new Set(title.toLowerCase().replace(/[^a-z0-9' ]/gu, " ").split(/\s+/u).filter((w) => w.length > 2 && !STOP.has(w)).map(stem))
const BUGGY = ["fails", "error", "typeerror", "crash", "doesn't", "nothing", "can't", "blurry", "timeout", "flood", "wrong", "don't", "broken"]

/** How alike two titles are: the share of their words they have in common. */
export const likeness = (a: string, b: string) => {
	const x = words(a)
	const y = words(b)
	const shared = [...x].filter((w) => y.has(w)).length
	return x.size === 0 || y.size === 0 ? 0 : shared / Math.min(x.size, y.size)
}

/** The sample model: suggestions for one issue in triage, from the team's other issues. */
export const suggestFor = (issue: Item, all: ReadonlyArray<Item>, states: ReadonlyArray<WorkflowState>): ReadonlyArray<TriageSuggestion> => {
	const v = issueValues(issue)
	if (!inTriage(states, issue)) return []
	const team = all.filter((i) => i.id !== issue.id && issueValues(i).team === v.team && !inTriage(states, i))
	const out: Array<TriageSuggestion> = []
	const make = (key: TriageSuggestion["key"], field: string, value: SuggestValue, reason: string) =>
		out.push({ id: `${issue.id}:${key}`, issue: issue.id, key, field, value, status: "pending", reason })

	const match = team.map((i) => ({ i, score: likeness(issue.title, i.title) })).sort((a, b) => b.score - a.score)[0]
	if (match !== undefined && match.score >= 0.5) {
		make("duplicateOf", "Duplicate of", { value: match.i.id, label: `${match.i.id} ${match.i.title}` }, `Its title shares most of its words with ${match.i.id}, filed in the same team.`)
	}
	// whoever worked the most issues with words in common
	const counts = new Map<string, number>()
	for (const other of team) {
		const assignee = other.values["assignee"]
		if (typeof assignee === "string" && likeness(issue.title, other.title) > 0) counts.set(assignee, (counts.get(assignee) ?? 0) + 1)
	}
	const best = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]
	const person = best === undefined ? undefined : personOptions.find((p) => p.value === best[0])
	if (issue.values["assignee"] == null && person !== undefined && best !== undefined) {
		make("assignee", "Assignee", { value: person.value, label: person.label, ...(person.glyph === undefined ? {} : { glyph: person.glyph }) },
			`${person.label} worked on ${best[1] === 1 ? "an issue" : `${best[1]} issues`} like this one.`)
	}
	const labels = Array.isArray(issue.values["labels"]) ? issue.values["labels"] : []
	const bug = labelOptions.find((l) => l.value === "bug")
	if (!labels.includes("bug") && bug !== undefined && BUGGY.some((w) => issue.title.toLowerCase().includes(w))) {
		make("labels", "Label", { value: "bug", label: bug.label }, "It describes something that stopped working.")
	}
	if (issue.values["priority"] == null && v.source === "Error tracker") {
		make("priority", "Priority", { value: "high", label: "High" }, "The error tracker filed it from errors people are hitting now.")
	}
	return out
}
