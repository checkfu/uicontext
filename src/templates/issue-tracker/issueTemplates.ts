import { Command, Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import type { MenuEntry } from "../../Menu.core.ts"
import type { Value } from "../../domain/Record.ts"
import { localeSource } from "../../locale/key.ts"
import { themeSource } from "../../theme/key.ts"
import { estimateOptions, labelOptions, priorityOptions } from "./domain/Issue.ts"
import { ordered, stateOf, type WorkflowState } from "../../domain/Workflow.ts"
import { changeTemplates, type IssueTemplate, type TemplateChange } from "./domain/Team.ts"
import { emptyWorkspace, people, teams, startingTeams, type LiveTeam } from "./domain/Workspace.ts"
import { GetWorkspace } from "./queries/GetWorkspace.ts"
import { ChangeTemplates } from "./writes.ts"

// Issue templates, for the browser's Settings page and the phone's: a row per template with its
// menu (edit, remove), and a form for a new one or an edit: name, title, description, and the fields
// it sets (team, status, priority, assignee, estimate, labels). A new issue picks one of its team's
// to start from. The hosts draw the rows and the form.

const Draft = Schema.Struct({
	/** null for a new template */
	id: Schema.NullOr(Schema.String),
	name: Schema.String,
	title: Schema.String,
	description: Schema.String,
	team: Schema.NullOr(Schema.String),
	status: Schema.NullOr(Schema.String),
	priority: Schema.NullOr(Schema.String),
	assignee: Schema.NullOr(Schema.String),
	estimate: Schema.NullOr(Schema.String),
	labels: Schema.Array(Schema.String),
})
export type TemplateDraft = typeof Draft.Type

export const TemplatesMessage = UiSchema.TaggedEnum({
	PressedNew: {},
	/** a row menu's action: edit or remove */
	PickedAction: { id: Schema.String, action: Schema.String },
	EditedName: { value: Schema.String },
	EditedTitle: { value: Schema.String },
	EditedDescription: { value: Schema.String },
	/** a priority's value, or "none" */
	PickedPriority: { value: Schema.String },
	/** a team, status, person or estimate, or "none" */
	PickedField: { field: Schema.Literals(["team", "status", "assignee", "estimate"]), value: Schema.String },
	ToggledLabel: { value: Schema.String, on: Schema.Boolean },
	PressedSave: {},
	PressedCancel: {},
	PressedConfirmRemove: {},
	Settled: {},
	Refused: { reason: Schema.String },
})
export type TemplatesMessage = typeof TemplatesMessage.Type

const TemplatesModel = Schema.Struct({
	editing: Schema.NullOr(Draft),
	removing: Schema.NullOr(Schema.String),
	busy: Schema.Boolean,
	/** why the last change didn't happen */
	problem: Schema.NullOr(Schema.String),
})

const TemplatesDefinition = Component.define({
	name: "TrackerIssueTemplates",
	props: Schema.Struct({}),
	model: TemplatesModel,
	message: TemplatesMessage,
	reads: { locale: localeSource, theme: themeSource },
	queries: { workspace: { query: GetWorkspace, args: () => ({}) } },
})

const NONE = "none"
const blank: TemplateDraft = { id: null, name: "", title: "", description: "", team: null, status: null, priority: null, assignee: null, estimate: null, labels: [] }

/** The templates with no view; the browser and the phone finish it with their own. */
export const TemplatesLogic = TemplatesDefinition.logic({
	init: () => ({ editing: null, removing: null, busy: false, problem: null }),
	update: ($, message) => {
		const templates = AsyncResult.getOrElse($.queries.workspace, () => emptyWorkspace).templates
		const edit = (f: (d: TemplateDraft) => TemplateDraft) => ($.model.editing === null ? $.model : $.evolve({ editing: f($.model.editing), problem: null }))
		// checked here first, so a slip shows at once; the service checks again
		const send = (change: TemplateChange, next: Partial<typeof TemplatesModel.Type>) => {
			const checked = changeTemplates(templates, change, "new")
			if ("problem" in checked) return $.evolve({ problem: checked.problem })
			return $.evolve({ ...next, busy: true, problem: null }).run(ChangeTemplates.make({ change }).pipe(
				Command.match({ onSuccess: () => TemplatesMessage.Settled(), onFailure: ({ reason }) => TemplatesMessage.Refused({ reason }) }),
			))
		}
		switch (message._tag) {
			case "PressedNew": return $.evolve({ editing: blank, removing: null, problem: null })
			case "PickedAction": {
				const template = templates.find((t) => t.id === message.id)
				if (template === undefined) return $.model
				return message.action === "remove"
					? $.evolve({ removing: template.id, editing: null, problem: null })
					: $.evolve({ editing: { ...template }, removing: null, problem: null })
			}
			case "EditedName": return edit((d) => ({ ...d, name: message.value }))
			case "EditedTitle": return edit((d) => ({ ...d, title: message.value }))
			case "EditedDescription": return edit((d) => ({ ...d, description: message.value }))
			case "PickedPriority": return edit((d) => ({ ...d, priority: message.value === NONE ? null : message.value }))
			case "PickedField": return edit((d) => ({ ...d, [message.field]: message.value === NONE ? null : message.value }))
			case "ToggledLabel": return edit((d) => ({ ...d, labels: message.on ? [...d.labels.filter((l) => l !== message.value), message.value] : d.labels.filter((l) => l !== message.value) }))
			case "PressedCancel": return $.evolve({ editing: null, removing: null, problem: null })
			case "PressedSave": {
				const d = $.model.editing
				return d === null || $.model.busy ? $.model : send({ _tag: "Save", ...d }, { editing: null })
			}
			case "PressedConfirmRemove": {
				const id = $.model.removing
				return id === null || $.model.busy ? $.model : send({ _tag: "Remove", id }, { removing: null })
			}
			case "Settled": return $.evolve({ busy: false })
			case "Refused": return $.evolve({ busy: false, problem: message.reason })
		}
	},
})

export const templatesLead = "A new issue can start from one: its words and fields fill in. A team's own templates show only in that team."

/** "Platform · Todo · Urgent · Noor Patel · 2 points · Bug", or that it sets no fields. */
export const templateSummary = (t: Omit<IssueTemplate, "id" | "name" | "title" | "description">, states: ReadonlyArray<WorkflowState>, teams: ReadonlyArray<LiveTeam> = startingTeams, choices: ReadonlyArray<{ readonly value: string; readonly label: string }> = labelOptions) => {
	const labels = t.labels.map((l) => choices.find((o) => o.value === l)?.label ?? l).join(", ")
	return [
		t.team === null ? "Every team" : teams.find((x) => x.id === t.team)?.name,
		stateOf(states, t.status)?.name,
		priorityOptions.find((p) => p.value === t.priority)?.label,
		people.find((p) => p.id === t.assignee)?.name,
		t.estimate === null ? undefined : `${t.estimate} ${t.estimate === "1" ? "point" : "points"}`,
		labels,
	].filter((s) => s !== undefined && s !== "").join(" · ")
}

/** The choices for a template's team, status and assignee, "none" first. New work skips triage. */
export const fieldChoices = (states: ReadonlyArray<WorkflowState>) => ({
	team: [{ value: NONE, label: "Every team" }, ...teams.map((t) => ({ value: t.id, label: t.name }))],
	status: [{ value: NONE, label: "Default status" }, ...ordered(states).filter((s) => s.category !== "triage").map((s) => ({ value: s.id, label: s.name }))],
	assignee: [{ value: NONE, label: "No assignee" }, ...people.map((p) => ({ value: p.id, label: p.name }))],
	estimate: [{ value: NONE, label: "No estimate" }, ...estimateOptions.map((o) => ({ value: o.value, label: `${o.label} ${o.value === "1" ? "point" : "points"}` }))],
})
export const fieldChoice = (value: string | null) => value ?? NONE

export const templateMenu: ReadonlyArray<MenuEntry> = [
	{ _tag: "Item", value: "edit", label: "Edit" },
	{ _tag: "Separator" },
	{ _tag: "Item", value: "remove", label: "Remove…", tone: "danger" },
]

/** The priority choices, "No priority" first. */
export const priorityChoices = [{ value: NONE, label: "No priority" }, ...priorityOptions.map(({ value, label }) => ({ value, label }))]
export const priorityChoice = (priority: string | null) => priority ?? NONE

/** The fields a template sets, beside its labels. */
const setKeys = ["status", "priority", "assignee", "estimate"] as const

/**
 * A new issue after picking `next` in place of `previous`: an empty or untouched title and
 * description take the template's, and the fields and labels it sets replace the last template's.
 */
export const applyTemplate = (
	draft: { readonly title: string; readonly description: string; readonly values: Readonly<Record<string, Value>> },
	previous: IssueTemplate | undefined,
	next: IssueTemplate | undefined,
) => {
	const untouched = (now: string, was: string | undefined) => now.trim() === "" || now === was
	// a field the last template set, and nobody changed since, goes back to empty
	const fields = Object.fromEntries(setKeys.map((key) => {
		const now = draft.values[key] ?? null
		const was = previous?.[key] ?? null
		return [key, next?.[key] ?? (was !== null && now === was ? null : now)]
	}))
	const labels = Array.isArray(draft.values["labels"]) ? draft.values["labels"] : []
	const kept = labels.filter((l) => !(previous?.labels ?? []).includes(l))
	return {
		title: untouched(draft.title, previous?.title) ? (next?.title ?? "") : draft.title,
		description: untouched(draft.description, previous?.description) ? (next?.description ?? "") : draft.description,
		values: {
			...draft.values,
			...fields,
			labels: [...kept, ...(next?.labels ?? []).filter((l) => !kept.includes(l))],
		},
	}
}
