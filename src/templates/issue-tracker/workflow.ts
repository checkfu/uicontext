import { Command, Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import type { MenuEntry } from "../../Menu.core.ts"
import type { Item } from "../../domain/Record.ts"
import { categoryLabel, changeWorkflow, fallbackFor, ordered, removeProblem, StateCategory, stateColors, stateOf, type WorkflowChange, type WorkflowState } from "../../domain/Workflow.ts"
import { localeSource } from "../../locale/key.ts"
import { themeSource } from "../../theme/key.ts"
import { issueValues } from "./domain/IssueValues.ts"
import { emptyWorkspace } from "./domain/Workspace.ts"
import { GetWorkspace } from "./queries/GetWorkspace.ts"
import { ListIssues } from "./queries/ListIssues.ts"
import { ChangeWorkflow } from "./writes.ts"

// The workflow's states, for the browser's Settings page and the phone's Settings screen: rename one
// in place, recolor or reorder it from its menu, add one to a category, and remove one, which asks
// where its issues go first. The rules are the kit's (`changeWorkflow`); the hosts draw the rows.

export const WorkflowMessage = UiSchema.TaggedEnum({
	PressedRename: { state: Schema.String },
	PressedAdd: { category: StateCategory },
	EditedName: { name: Schema.String },
	PressedSave: {},
	PressedCancel: {},
	/** a row menu's action: rename, up, down or remove */
	PickedAction: { state: Schema.String, action: Schema.String },
	PickedColor: { state: Schema.String, color: Schema.String },
	PickedInto: { state: Schema.String },
	PressedConfirmRemove: {},
	Settled: {},
	Refused: { reason: Schema.String },
})
export type WorkflowMessage = typeof WorkflowMessage.Type

const WorkflowModel = Schema.Struct({
	/** the name being typed: a state's new name, or a new state's (`state` null) in `category` */
	editing: Schema.NullOr(Schema.Struct({ state: Schema.NullOr(Schema.String), category: StateCategory, name: Schema.String })),
	/** the state being removed and where its issues go */
	removing: Schema.NullOr(Schema.Struct({ state: Schema.String, into: Schema.String })),
	busy: Schema.Boolean,
	/** why the last change didn't happen */
	problem: Schema.NullOr(Schema.String),
})
export type WorkflowModel = typeof WorkflowModel.Type

const WorkflowDefinition = Component.define({
	name: "TrackerWorkflow",
	props: Schema.Struct({}),
	model: WorkflowModel,
	message: WorkflowMessage,
	reads: { locale: localeSource, theme: themeSource },
	queries: {
		workspace: { query: GetWorkspace, args: () => ({}) },
		issues: { query: ListIssues, args: () => ({}) },
	},
})

const ask = (change: WorkflowChange) =>
	ChangeWorkflow.make({ change }).pipe(Command.match({ onSuccess: () => WorkflowMessage.Settled(), onFailure: ({ reason }) => WorkflowMessage.Refused({ reason }) }))

/** The editor with no view; the browser and the phone finish it with their own. */
export const WorkflowLogic = WorkflowDefinition.logic({
	init: () => ({ editing: null, removing: null, busy: false, problem: null }),
	update: ($, message) => {
		const states = AsyncResult.getOrElse($.queries.workspace, () => emptyWorkspace).states
		// checked here first, so a slip shows at once; the service checks again
		const send = (change: WorkflowChange, next: Partial<WorkflowModel> = {}) => {
			const checked = changeWorkflow(states, change, "new")
			return "problem" in checked ? $.evolve({ problem: checked.problem }) : $.evolve({ ...next, busy: true, problem: null }).run(ask(change))
		}
		const rename = (id: string) => {
			const state = stateOf(states, id)
			return state === undefined ? $.model : $.evolve({ editing: { state: state.id, category: state.category, name: state.name }, removing: null, problem: null })
		}
		switch (message._tag) {
			case "PressedRename": return rename(message.state)
			case "PressedAdd": return $.evolve({ editing: { state: null, category: message.category, name: "" }, problem: null })
			case "EditedName": return $.model.editing === null ? $.model : $.evolve({ editing: { ...$.model.editing, name: message.name }, problem: null })
			case "PressedCancel": return $.evolve({ editing: null, removing: null, problem: null })
			case "PressedSave": {
				const editing = $.model.editing
				if (editing === null || $.model.busy) return $.model
				if (editing.state !== null && stateOf(states, editing.state)?.name === editing.name.trim()) return $.evolve({ editing: null })
				const color = stateColors[states.filter((s) => s.category === editing.category).length % stateColors.length]!
				return send(editing.state === null
					? { _tag: "Add", category: editing.category, name: editing.name, color }
					: { _tag: "Rename", state: editing.state, name: editing.name }, { editing: null })
			}
			case "PickedAction":
				switch (message.action) {
					case "rename": return rename(message.state)
					case "up": case "down": return send({ _tag: "Move", state: message.state, by: message.action === "up" ? -1 : 1 })
					case "remove": {
						const problem = removeProblem(states, message.state)
						const into = fallbackFor(states, message.state)
						return problem !== null || into === undefined ? $.evolve({ problem }) : $.evolve({ removing: { state: message.state, into }, problem: null })
					}
					default: return $.model
				}
			case "PickedColor": return send({ _tag: "Recolor", state: message.state, color: message.color })
			case "PickedInto": return $.model.removing === null ? $.model : $.evolve({ removing: { ...$.model.removing, into: message.state } })
			case "PressedConfirmRemove": {
				const removing = $.model.removing
				return removing === null || $.model.busy ? $.model : send({ _tag: "Remove", state: removing.state, into: removing.into }, { removing: null })
			}
			case "Settled": return $.evolve({ busy: false })
			case "Refused": return $.evolve({ busy: false, problem: message.reason })
		}
	},
})

/** How many issues sit in each state. */
export const issueCounts = (issues: ReadonlyArray<Item>): Readonly<Record<string, number>> => {
	const out: Record<string, number> = {}
	for (const issue of issues) {
		const status = issueValues(issue).status
		if (status !== undefined) out[status] = (out[status] ?? 0) + 1
	}
	return out
}

/** "No issues", "1 issue", "12 issues" */
export const issueCount = (n: number) => (n === 0 ? "No issues" : n === 1 ? "1 issue" : `${n} issues`)

export const colorNames: Readonly<Record<string, string>> = {
	"#a1a1aa": "Gray", "#6366f1": "Indigo", "#0ea5e9": "Blue", "#22c55e": "Green", "#eab308": "Yellow", "#f97316": "Orange", "#ef4444": "Red", "#a855f7": "Purple",
}

/** The categories in order, each with its states. */
export const workflowGroups = (states: ReadonlyArray<WorkflowState>) =>
	(["triage", "backlog", "unstarted", "started", "completed", "canceled"] as const).map((category) => ({
		category,
		label: categoryLabel[category],
		states: ordered(states).filter((s) => s.category === category),
	}))

/** A state's menu: rename, color, move within its category, and remove when the rules allow it. */
export const stateMenu = (states: ReadonlyArray<WorkflowState>, state: WorkflowState): ReadonlyArray<MenuEntry> => {
	const same = ordered(states).filter((s) => s.category === state.category)
	const at = same.indexOf(state)
	const problem = removeProblem(states, state.id)
	return [
		{ _tag: "Item", value: "rename", label: "Rename" },
		{ _tag: "Submenu", value: "color", label: "Color", entries: [{ _tag: "Radio", group: "color", value: state.color, options: stateColors.map((c) => ({ value: c, label: colorNames[c] ?? c })) }] },
		...(same.length > 1 ? [
			{ _tag: "Item" as const, value: "up", label: "Move up", disabled: at === 0 },
			{ _tag: "Item" as const, value: "down", label: "Move down", disabled: at === same.length - 1 },
		] : []),
		{ _tag: "Separator" },
		{ _tag: "Item", value: "remove", label: "Remove…", tone: "danger", disabled: problem !== null, ...(problem === null ? {} : { description: problem }) },
	]
}

/** Where a removed state's issues can go: every other state, in order. */
export const intoChoices = (states: ReadonlyArray<WorkflowState>, removing: string) =>
	ordered(states).filter((s) => s.id !== removing && s.category !== "triage")
