import { Schema } from "effect"
import type { Glyph } from "./Glyph.ts"
import type { PropertyOption } from "./Record.ts"

// A workflow's states, as data a team edits: each state has a name, a color and a category, and the
// app reads only the category (is it open, started, done?). Teams add "In Review" or "QA" as started
// states, rename "Todo", or remove one; issues, tickets or tasks in a removed state move to another.

/** In order: new work waits in triage, is planned (backlog, unstarted), worked (started), then closed. */
export const StateCategory = /* @__PURE__ */ Schema.Literals(["triage", "backlog", "unstarted", "started", "completed", "canceled"])
export type StateCategory = typeof StateCategory.Type

export const stateCategories: ReadonlyArray<StateCategory> = StateCategory.literals

export const categoryLabel: Readonly<Record<StateCategory, string>> = {
	triage: "Triage", backlog: "Backlog", unstarted: "Unstarted", started: "Started", completed: "Completed", canceled: "Canceled",
}

export const WorkflowState = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	/** a hex color */
	color: Schema.String,
	category: StateCategory,
})
export type WorkflowState = typeof WorkflowState.Type

/** The colors a state can take. */
export const stateColors: ReadonlyArray<string> = ["#a1a1aa", "#6366f1", "#0ea5e9", "#22c55e", "#eab308", "#f97316", "#ef4444", "#a855f7"]

/** The states in workflow order: by category, and in the team's order within one. */
export const ordered = (states: ReadonlyArray<WorkflowState>): ReadonlyArray<WorkflowState> =>
	stateCategories.flatMap((c) => states.filter((s) => s.category === c))

export const stateOf = (states: ReadonlyArray<WorkflowState>, id: unknown): WorkflowState | undefined =>
	typeof id === "string" ? states.find((s) => s.id === id) : undefined

/** The category of a state id; undefined for an id the workflow doesn't have. */
export const categoryOf = (states: ReadonlyArray<WorkflowState>, id: unknown): StateCategory | undefined => stateOf(states, id)?.category

/** Done or canceled. */
export const isClosedCategory = (category: StateCategory | undefined) => category === "completed" || category === "canceled"

/** Work has begun: started or completed. */
export const isStartedCategory = (category: StateCategory | undefined) => category === "started" || category === "completed"

/** The first state of a category: where accepted work lands (unstarted), what done means (completed). */
export const firstOf = (states: ReadonlyArray<WorkflowState>, category: StateCategory): WorkflowState | undefined =>
	states.find((s) => s.category === category)

/** A state's ring: empty when planned, filling through the started states, full with a mark once closed. */
export const stateGlyph = (states: ReadonlyArray<WorkflowState>, state: WorkflowState): Glyph => {
	const base = { _tag: "Ring" as const, color: state.color, label: state.name }
	switch (state.category) {
		case "triage": return { ...base, progress: 0, dashed: true, mark: "arrow" }
		case "backlog": return { ...base, progress: 0, dashed: true }
		case "unstarted": return { ...base, progress: 0 }
		case "started": {
			const started = states.filter((s) => s.category === "started")
			return { ...base, progress: (started.indexOf(state) + 1) / (started.length + 1) }
		}
		case "completed": return { ...base, progress: 1, mark: "check" }
		case "canceled": return { ...base, progress: 1, mark: "cross" }
	}
}

const optionCache = new WeakMap<ReadonlyArray<WorkflowState>, ReadonlyArray<PropertyOption>>()

/** The states as a select field's choices, in workflow order. The same states give the same array. */
export const stateOptions = (states: ReadonlyArray<WorkflowState>): ReadonlyArray<PropertyOption> => {
	const cached = optionCache.get(states)
	if (cached !== undefined) return cached
	const out = ordered(states).map((s) => ({ value: s.id, label: s.name, glyph: stateGlyph(states, s) }))
	optionCache.set(states, out)
	return out
}

// --- editing ----------------------------------------------------------------------------------------

/** A change to the workflow. Removing a state moves what's in it `into` another state. */
export const WorkflowChange = /* @__PURE__ */ Schema.Union([
	Schema.TaggedStruct("Add", { category: StateCategory, name: Schema.String, color: Schema.String }),
	Schema.TaggedStruct("Rename", { state: Schema.String, name: Schema.String }),
	Schema.TaggedStruct("Recolor", { state: Schema.String, color: Schema.String }),
	/** one place earlier (-1) or later (1) within its category */
	Schema.TaggedStruct("Move", { state: Schema.String, by: Schema.Number }),
	Schema.TaggedStruct("Remove", { state: Schema.String, into: Schema.String }),
])
export type WorkflowChange = typeof WorkflowChange.Type

const nameProblem = (states: ReadonlyArray<WorkflowState>, name: string, self: string | null) => {
	const trimmed = name.trim()
	if (trimmed === "") return "Name the state."
	if (trimmed.length > 30) return "Keep the name under 30 characters."
	const twin = states.find((s) => s.id !== self && s.name.trim().toLowerCase() === trimmed.toLowerCase())
	return twin === undefined ? null : `There's already a state called ${twin.name}.`
}

/** Why a state can't be removed, or null: triage stays, and every category keeps one state. */
export const removeProblem = (states: ReadonlyArray<WorkflowState>, id: string): string | null => {
	const state = stateOf(states, id)
	if (state === undefined) return "That state no longer exists."
	if (state.category === "triage") return "Triage can't be removed."
	if (states.filter((s) => s.category === state.category).length === 1) return `${categoryLabel[state.category]} needs at least one state.`
	return null
}

/** The workflow after `change`, or why it can't be. `id` names a new state. */
export const changeWorkflow = (states: ReadonlyArray<WorkflowState>, change: WorkflowChange, id: string):
	{ readonly states: ReadonlyArray<WorkflowState> } | { readonly problem: string } => {
	switch (change._tag) {
		case "Add": {
			if (change.category === "triage") return { problem: "Triage has one state." }
			const problem = nameProblem(states, change.name, null)
			if (problem !== null) return { problem }
			return { states: ordered([...states, { id, name: change.name.trim(), color: change.color, category: change.category }]) }
		}
		case "Rename": {
			if (stateOf(states, change.state) === undefined) return { problem: "That state no longer exists." }
			const problem = nameProblem(states, change.name, change.state)
			if (problem !== null) return { problem }
			return { states: states.map((s) => (s.id === change.state ? { ...s, name: change.name.trim() } : s)) }
		}
		case "Recolor":
			if (stateOf(states, change.state) === undefined) return { problem: "That state no longer exists." }
			return { states: states.map((s) => (s.id === change.state ? { ...s, color: change.color } : s)) }
		case "Move": {
			const state = stateOf(states, change.state)
			if (state === undefined) return { problem: "That state no longer exists." }
			const all = [...ordered(states)]
			const at = all.indexOf(state)
			const to = at + Math.sign(change.by)
			if (all[to]?.category !== state.category) return { states }
			all[at] = all[to]!
			all[to] = state
			return { states: all }
		}
		case "Remove": {
			const problem = removeProblem(states, change.state)
			if (problem !== null) return { problem }
			if (change.into === change.state || stateOf(states, change.into) === undefined) return { problem: "Pick another state for its issues." }
			return { states: states.filter((s) => s.id !== change.state) }
		}
	}
}

/** Where a removed state's work goes by default: the state before it in its category, else after it. */
export const fallbackFor = (states: ReadonlyArray<WorkflowState>, id: string): string | undefined => {
	const state = stateOf(states, id)
	if (state === undefined) return undefined
	const same = states.filter((s) => s.category === state.category)
	const at = same.indexOf(state)
	return (same[at - 1] ?? same[at + 1])?.id
}
