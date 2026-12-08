import { Command, Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import type { MenuEntry } from "../../Menu.core.ts"
import type { Value } from "../../domain/Record.ts"
import { localeSource } from "../../locale/key.ts"
import { themeSource } from "../../theme/key.ts"
import { labelOptions, priorityOptions } from "./domain/Issue.ts"
import { changeTemplates, type IssueTemplate, type TemplateChange } from "./domain/Team.ts"
import { emptyWorkspace } from "./domain/Workspace.ts"
import { GetWorkspace } from "./queries/GetWorkspace.ts"
import { ChangeTemplates } from "./writes.ts"

// Issue templates, for the browser's Settings page and the phone's: a row per template with its
// menu (edit, remove), and a form for a new one or an edit: name, title, description, priority and
// labels. A new issue picks one to start from. The hosts draw the rows and the form.

const Draft = Schema.Struct({
	/** null for a new template */
	id: Schema.NullOr(Schema.String),
	name: Schema.String,
	title: Schema.String,
	description: Schema.String,
	priority: Schema.NullOr(Schema.String),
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
const blank: TemplateDraft = { id: null, name: "", title: "", description: "", priority: null, labels: [] }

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

export const templatesLead = "A new issue can start from one: its title, description, priority and labels fill in."

/** "High · Bug, Customer", or what it leaves empty. */
export const templateSummary = (t: Pick<IssueTemplate, "priority" | "labels">) => {
	const priority = priorityOptions.find((p) => p.value === t.priority)?.label
	const labels = t.labels.map((l) => labelOptions.find((o) => o.value === l)?.label ?? l).join(", ")
	return [priority, labels].filter((s) => s !== undefined && s !== "").join(" · ") || "No priority or labels"
}

export const templateMenu: ReadonlyArray<MenuEntry> = [
	{ _tag: "Item", value: "edit", label: "Edit" },
	{ _tag: "Separator" },
	{ _tag: "Item", value: "remove", label: "Remove…", tone: "danger" },
]

/** The priority choices, "No priority" first. */
export const priorityChoices = [{ value: NONE, label: "No priority" }, ...priorityOptions.map(({ value, label }) => ({ value, label }))]
export const priorityChoice = (priority: string | null) => priority ?? NONE

/**
 * A new issue after picking `next` in place of `previous`: an empty or untouched title and
 * description take the template's, and its priority and labels replace the last template's.
 */
export const applyTemplate = (
	draft: { readonly title: string; readonly description: string; readonly values: Readonly<Record<string, Value>> },
	previous: IssueTemplate | undefined,
	next: IssueTemplate | undefined,
) => {
	const untouched = (now: string, was: string | undefined) => now.trim() === "" || now === was
	const priority = draft.values["priority"] ?? null
	const labels = Array.isArray(draft.values["labels"]) ? draft.values["labels"] : []
	const kept = labels.filter((l) => !(previous?.labels ?? []).includes(l))
	return {
		title: untouched(draft.title, previous?.title) ? (next?.title ?? "") : draft.title,
		description: untouched(draft.description, previous?.description) ? (next?.description ?? "") : draft.description,
		values: {
			...draft.values,
			priority: next?.priority ?? (previous?.priority != null && priority === previous.priority ? null : priority),
			labels: [...kept, ...(next?.labels ?? []).filter((l) => !kept.includes(l))],
		},
	}
}
