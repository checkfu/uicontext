import * as Native from "@effect/ui-native/Native"
import { DatePeriod } from "../../../../dates/Periods.ts"
import { Command, Component, UiSchema } from "effect/ui"
import { Layer, Schema } from "effect"
import { only } from "../../../../Emit.ts"
import { Button } from "../../../../native/Button.ts"
import { CheckboxGroup } from "../../../../native/CheckboxGroup.ts"
import { DatePicker } from "../../../../native/DatePicker.ts"
import { Combobox } from "../../../../native/Picker.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { TextField } from "../../../../native/TextField.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { Label } from "../../../../domain/Labels.ts"
import { Block, fromMarkdown, toMarkdown } from "../../../../Blocks.ts"
import { blankProject, draftOf, formBlockerChoices, KeptProjectDraft, people, Project, ProjectDraft, projectDraftWorthKeeping, projectProblem, ProjectStatus, ProjectStatusDef, teams, activeTeams, emptyWorkspace, addMilestone, changeMilestone, removeMilestone, withPriority } from "../../domain/Workspace.ts"
import { priorityOptions } from "../../domain/Issue.ts"
import { Adding, addedLabel, addedStatus, kindOptions, NEW_STATUS, pickStatus } from "../../projectForm.ts"
import { issueKeysOf } from "../../rich-text.ts"
import { IssuesLive } from "../../services/Issues.ts"
import { AddProjectLabel, DefineProjectStatus, KeepProjectDraft, SaveProject, TrashProject } from "../../writes.ts"
import { AsyncResult } from "effect/reactivity"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { ListIssues } from "../../queries/ListIssues.ts"
import { RichEditor } from "../RichEditor.ts"

// The project form in a sheet: a new project from Projects, or an existing one's fields from its
// screen, with Move to trash. A new one with words in it is kept in Drafts when the sheet closes or
// on Save as draft, and finished later from there (`kept`). The same rules as the browser's form,
// from `projectProblem`.

export const ProjectSheetEvents = UiSchema.TaggedEnum({
	Saved: { id: Schema.String, name: Schema.String, created: Schema.Boolean },
	/** put aside as a draft */
	Kept: { id: Schema.String },
	Trashed: { id: Schema.String, name: Schema.String },
	Closed: {},
})

/** A Markdown description as the editor's blocks, with the same ids each time it's drawn. */
const startingBlocks = (markdown: string) => {
	let n = 0
	return fromMarkdown(markdown, () => `project-b${n++}`)
}

const Field = Schema.Literals(["name", "summary", "status", "priority", "lead", "start", "target"])

export const ProjectSheetMessage = UiSchema.TaggedEnum({
	Edited: { field: Field, value: Schema.String },
	PickedTarget: { value: Schema.String, period: DatePeriod },
	PickedTeams: { teams: Schema.Array(Schema.String) },
	PickedLabels: { labels: Schema.Array(Schema.String) },
	PickedMembers: { members: Schema.Array(Schema.String) },
	PickedBlockers: { blockedBy: Schema.Array(Schema.String) },
	ChangedDescription: { blocks: Schema.Array(Block) },
	PressedSaveDraft: {},
	SucceededKeep: { id: Schema.String },
	PressedAddMilestone: {},
	EditedMilestone: { at: Schema.Number, name: Schema.String },
	PickedMilestoneDate: { at: Schema.Number, target: Schema.String },
	PressedRemoveMilestone: { at: Schema.Number },
	PressedNewLabel: {},
	EditedNewName: { name: Schema.String },
	PickedNewKind: { category: Schema.String },
	PressedAdd: {},
	PressedCancelNew: {},
	AddedStatus: { status: ProjectStatusDef },
	AddedLabel: { label: Label },
	PressedSave: {},
	PressedTrash: {},
	Closed: {},
	SucceededSave: { project: Project },
	SucceededTrash: {},
	Failed: { reason: Schema.String },
})

const styles = themed((t) => ({
	problem: { ...t.type.body, color: t.color.danger },
	row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: t.space.sm },
	milestones: { gap: t.space.sm },
	milestone: { gap: t.space.xs },
	heading: { ...t.type.control, color: t.color.fg },
} as const))

const noGlyph = { _tag: "Text", text: "" } as const

/** Puts the sheet aside as a draft: the one it was reopened from, or a new one. */
const keepDraft = (kept: KeptProjectDraft | undefined, draft: ProjectDraft) =>
	KeepProjectDraft.make({ id: kept?.id ?? null, draft }).pipe(Command.map(({ id }) => ProjectSheetMessage.SucceededKeep({ id })))

export const ProjectSheetNoDeps = Native.component({
	name: "ProjectSheet",
	props: Schema.Struct({
		/** null for a new project */
		project: Schema.NullOr(Project),
		projects: Schema.Array(Project),
		me: Schema.String,
		now: Schema.String,
		/** a new project put aside earlier, to finish */
		kept: Schema.optional(KeptProjectDraft),
	}),
	model: Schema.Struct({ draft: ProjectDraft, body: Schema.NullOr(Schema.Array(Block)), problem: Schema.NullOr(Schema.String), busy: Schema.NullOr(Schema.Literals(["save", "trash", "add", "keep"])), adding: Adding }),
	message: ProjectSheetMessage,
	events: ProjectSheetEvents,
	reads: { theme: themeSource },
	queries: { workspace: { query: GetWorkspace, args: () => ({}) }, issues: { query: ListIssues, args: () => ({}) } },
}).make({
	init: ($) => ({ draft: $.props.project !== null ? draftOf($.props.project) : $.props.kept?.draft ?? blankProject($.props.me, teams[0].id, $.props.now), body: null, problem: null, busy: null, adding: null }),
	update: {
		PickedMembers: ($, { members }) => $.evolve({ draft: (d) => ({ ...d, members }), problem: null }),
		PickedBlockers: ($, { blockedBy }) => $.evolve({ draft: (d) => ({ ...d, blockedBy }), problem: null }),
		ChangedDescription: ($, { blocks }) => $.evolve({ body: blocks, draft: (d) => ({ ...d, description: toMarkdown(blocks) }) }),
		PressedSaveDraft: ($) => ($.props.project !== null || $.model.busy !== null || !projectDraftWorthKeeping($.model.draft) ? $.model : $.evolve({ busy: "keep" }).run(keepDraft($.props.kept, $.model.draft))),
		SucceededKeep: ($, { id }) => $.evolve({ busy: null }).emit(ProjectSheetEvents.Kept({ id })),
		Edited: ($, { field, value }) => {
			if (field === "priority") return $.evolve({ draft: (d) => withPriority(d, value), problem: null })
			if (field !== "status") return $.evolve({ draft: (d) => ({ ...d, [field]: value }), problem: null })
			const picked = pickStatus($.model.draft, AsyncResult.getOrElse($.queries.workspace, () => emptyWorkspace).projectStatuses, value)
			return $.evolve({ draft: picked.draft, adding: picked.adding ?? $.model.adding, problem: null })
		},
		PickedLabels: ($, { labels }) => $.evolve({ draft: (d) => ({ ...d, labels }), problem: null }),
		PressedAddMilestone: ($) => $.evolve({ draft: addMilestone, problem: null }),
		EditedMilestone: ($, { at, name }) => $.evolve({ draft: (d) => changeMilestone(d, at, { name }), problem: null }),
		PickedMilestoneDate: ($, { at, target }) => $.evolve({ draft: (d) => changeMilestone(d, at, { target }), problem: null }),
		PressedRemoveMilestone: ($, { at }) => $.evolve({ draft: (d) => removeMilestone(d, at), problem: null }),
		PressedNewLabel: ($) => $.evolve({ adding: { kind: "label", name: "", category: $.model.draft.status }, problem: null }),
		PickedTarget: ($, { value, period }) => $.evolve({ draft: (d) => ({ ...d, target: value, targetPeriod: period }), problem: null }),
		EditedNewName: ($, { name }) => ($.model.adding === null ? $.model : $.evolve({ adding: { ...$.model.adding, name }, problem: null })),
		PickedNewKind: ($, { category }) => ($.model.adding === null || !Schema.is(ProjectStatus)(category) ? $.model : $.evolve({ adding: { ...$.model.adding, category } })),
		PressedCancelNew: ($) => ($.model.busy === "add" ? $.model : $.evolve({ adding: null, problem: null })),
		PressedAdd: ($) => {
			const adding = $.model.adding
			if (adding === null || $.model.busy !== null) return $.model
			const failed = ({ reason }: { readonly reason: string }) => ProjectSheetMessage.Failed({ reason })
			return $.evolve({ busy: "add" }).run(adding.kind === "status"
				? DefineProjectStatus.make({ name: adding.name, category: adding.category }).pipe(Command.match({ onSuccess: (status) => ProjectSheetMessage.AddedStatus({ status }), onFailure: failed }))
				: AddProjectLabel.make({ name: adding.name }).pipe(Command.match({ onSuccess: (label) => ProjectSheetMessage.AddedLabel({ label }), onFailure: failed })))
		},
		AddedStatus: ($, { status }) => $.evolve({ busy: null, adding: null, draft: (d) => addedStatus(d, status) }),
		AddedLabel: ($, { label }) => $.evolve({ busy: null, adding: null, draft: (d) => addedLabel(d, label) }),
		PickedTeams: ($, { teams: picked }) => $.evolve({ draft: (d) => ({ ...d, teams: picked }), problem: null }),
		PressedSave: ($) => {
			if ($.model.busy !== null) return $.model
			const id = $.props.project?.id ?? null
			const problem = projectProblem($.model.draft, $.props.projects, id)
			if (problem !== null) return $.evolve({ problem })
			const kept = id === null ? $.props.kept?.id : undefined
			return $.evolve({ busy: "save" }).run(SaveProject.make({ id, draft: $.model.draft, ...(kept === undefined ? {} : { kept }) }).pipe(Command.match({
				onSuccess: (project) => ProjectSheetMessage.SucceededSave({ project }),
				onFailure: ({ reason }) => ProjectSheetMessage.Failed({ reason }),
			})))
		},
		PressedTrash: ($) => {
			const project = $.props.project
			if (project === null || $.model.busy !== null) return $.model
			return $.evolve({ busy: "trash" }).run(TrashProject.make({ id: project.id, trashed: true }).pipe(Command.match({
				onSuccess: () => ProjectSheetMessage.SucceededTrash(),
				onFailure: ({ reason }) => ProjectSheetMessage.Failed({ reason }),
			})))
		},
		// a new project with words in it is kept as a draft on the way out, as a new issue is
		Closed: ($) => {
			if ($.model.busy !== null) return $.model
			return $.props.project !== null || !projectDraftWorthKeeping($.model.draft) ? $.emit(ProjectSheetEvents.Closed()) : $.evolve({ busy: "keep" }).run(keepDraft($.props.kept, $.model.draft))
		},
		SucceededSave: ($, { project }) => $.evolve({ busy: null }).emit(ProjectSheetEvents.Saved({ id: project.id, name: project.name, created: $.props.project === null })),
		SucceededTrash: ($) => $.evolve({ busy: null }).emit(ProjectSheetEvents.Trashed({ id: $.props.project?.id ?? "", name: $.props.project?.name ?? "" })),
		Failed: ($, { reason }) => $.evolve({ busy: null, problem: reason }),
	},
	view: (h, { draft, body, problem, busy, adding }) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const workspace = AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace)
		const issues = AsyncResult.getOrElse(h.queries.issues, () => [])
		const blockers = formBlockerChoices(workspace.projects, h.props.project?.id ?? null)
		const naming = (key: string) => adding !== null && h.view.key(key).style(s.row).children(
			TextField(h, { key: "new-name", label: adding.kind === "status" ? "New status" : "New label", value: adding.name, placeholder: adding.kind === "status" ? "In review" : "Revenue", onChange: (name) => ProjectSheetMessage.EditedNewName({ name }), onSubmit: ProjectSheetMessage.PressedAdd(), testID: "project-new-name" }),
			adding.kind === "status" && Combobox(h, {
				key: "new-kind",
				props: { name: "Kind", options: kindOptions.map((o) => ({ ...o, glyph: noGlyph })), selected: adding.category, empty: { value: "", label: "Kind", glyph: noGlyph } },
				onEmit: only({ RequestedChange: ({ value }) => ProjectSheetMessage.PickedNewKind({ category: value }) }),
			}),
			Button(h, { label: adding.kind === "status" ? "Add status" : "Add label", size: "sm", tone: "accent", busy: busy === "add", busyLabel: "Adding…", onPress: ProjectSheetMessage.PressedAdd(), testID: "project-add-new" }),
			Button(h, { label: "Cancel", size: "sm", emphasis: "ghost", onPress: ProjectSheetMessage.PressedCancelNew() }),
		)
		const existing = h.props.project
		const edit = (field: typeof Field.Type) => (value: string) => ProjectSheetMessage.Edited({ field, value })
		const today = h.props.now.slice(0, 10)
		return h.view.children(Sheet(h, {
			key: "project",
			open: true,
			title: existing === null ? "New project" : `Edit ${existing.name}`,
			onOpenChange: (open) => (open ? undefined : ProjectSheetMessage.Closed()),
			children: [
				TextField(h, { key: "name", label: "Name", value: draft.name, placeholder: "Offline mode", onChange: edit("name"), testID: "project-name" }),
				TextField(h, { key: "summary", label: "Summary", optional: true, multiline: true, value: draft.summary, placeholder: "The outcome, in a sentence.", onChange: edit("summary"), testID: "project-summary" }),
				h.text.key("description-label").style({ ...theme.type.meta, color: theme.color.muted }).prop("importantForAccessibility", "no").children("Description"),
				RichEditor(h, {
					key: "description",
					id: "project-description",
					label: "Description",
					blocks: body ?? startingBlocks(draft.description ?? ""),
					density: "compact",
					people,
					issues,
					teamKeys: issueKeysOf(issues),
					emptyPlaceholder: "The plan, the scope, what's out…",
					onChange: (blocks) => ProjectSheetMessage.ChangedDescription({ blocks }),
				}),
				Combobox(h, {
					key: "status",
					props: { name: "Status", options: [...workspace.projectStatuses.map((st) => ({ value: st.id, label: st.name, glyph: noGlyph })), { value: NEW_STATUS, label: "New status…", glyph: noGlyph }], selected: draft.statusId ?? draft.status, empty: { value: "", label: "Status", glyph: noGlyph } },
					onEmit: only({ RequestedChange: ({ value }) => ProjectSheetMessage.Edited({ field: "status", value }) }),
				}),
				Combobox(h, {
					key: "priority",
					props: { name: "Priority", options: [{ value: "", label: "No priority", glyph: noGlyph }, ...priorityOptions.map((o) => ({ value: o.value, label: o.label, glyph: o.glyph ?? noGlyph }))], selected: draft.priority ?? null, empty: { value: "", label: "Priority", glyph: noGlyph } },
					onEmit: only({ RequestedChange: ({ value }) => ProjectSheetMessage.Edited({ field: "priority", value }) }),
				}),
				Combobox(h, {
					key: "lead",
					props: { name: "Lead", options: people.map((p) => ({ value: p.id, label: p.name, glyph: { _tag: "Person" as const, id: p.id, name: p.name, agent: false } })), selected: draft.lead, empty: { value: "", label: "Lead", glyph: noGlyph } },
					onEmit: only({ RequestedChange: ({ value }) => ProjectSheetMessage.Edited({ field: "lead", value }) }),
				}),
				DatePicker(h, { key: "start", props: { label: "Start", value: draft.start, today, clearable: false }, onEmit: { RequestedClose: () => undefined, RequestedChange: ({ value }) => ProjectSheetMessage.Edited({ field: "start", value: value ?? "" }) } }),
				DatePicker(h, {
					key: "target",
					props: { label: "Target", value: draft.target, today, clearable: false, min: draft.start, periods: ["day", "month", "quarter", "half", "year"], period: draft.targetPeriod ?? "day" },
					onEmit: only({ RequestedChange: ({ value, period }) => (value === null ? undefined : ProjectSheetMessage.PickedTarget({ value, period: period ?? "day" })) }),
				}),
				CheckboxGroup(h, { key: "members", legend: "Members", options: people.filter((p) => p.id !== draft.lead).map((p) => ({ value: p.id, label: p.name })), value: (draft.members ?? []).filter((m) => m !== draft.lead), onChange: (picked) => ProjectSheetMessage.PickedMembers({ members: picked }) }),
				CheckboxGroup(h, { key: "teams", legend: "Teams", options: activeTeams(AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace)).map((t) => ({ value: t.id, label: t.name })), value: draft.teams, onChange: (picked) => ProjectSheetMessage.PickedTeams({ teams: picked }) }),
				adding?.kind === "status" && naming("naming-status"),
				h.view.key("milestones").style(s.milestones).children(
					h.text.style(s.heading).prop("role", "heading").children("Milestones"),
					...(draft.milestones ?? []).map((m, at) => h.view.key(m.id ?? `at-${at}`).style(s.milestone).children(
						TextField(h, { label: `Milestone ${at + 1} name`, hideLabel: true, value: m.name, placeholder: "Beta", onChange: (name) => ProjectSheetMessage.EditedMilestone({ at, name }), testID: `milestone-${at}-name` }),
						h.view.style(s.row).children(
							DatePicker(h, { key: `milestone-${m.id ?? at}`, props: { label: `Milestone ${at + 1} date`, hideLabel: true, value: m.target, today, min: draft.start, clearable: false }, onEmit: only({ RequestedChange: ({ value }) => (value === null ? undefined : ProjectSheetMessage.PickedMilestoneDate({ at, target: value })) }) }),
							Button(h, { label: "Remove", size: "sm", emphasis: "ghost", accessibilityLabel: m.name.trim() === "" ? `Remove milestone ${at + 1}` : `Remove ${m.name.trim()}`, onPress: ProjectSheetMessage.PressedRemoveMilestone({ at }), testID: `milestone-${at}-remove` }),
						),
					)),
					h.view.style(s.row).children(Button(h, { label: "Add milestone", size: "sm", emphasis: "ghost", onPress: ProjectSheetMessage.PressedAddMilestone(), testID: "project-add-milestone" })),
				),
				CheckboxGroup(h, { key: "labels", legend: "Labels", options: workspace.projectLabels.labels.map((l) => ({ value: l.id, label: l.name })), value: draft.labels ?? [], onChange: (picked) => ProjectSheetMessage.PickedLabels({ labels: picked }) }),
				adding?.kind === "label" ? naming("naming-label") : Button(h, { label: "New label", size: "sm", emphasis: "ghost", onPress: ProjectSheetMessage.PressedNewLabel(), testID: "project-new-label" }).key("new-label"),
				blockers.length > 0 && CheckboxGroup(h, { key: "blocked-by", legend: "Blocked by", options: blockers.map((p) => ({ value: p.id, label: p.name })), value: draft.blockedBy ?? [], onChange: (picked) => ProjectSheetMessage.PickedBlockers({ blockedBy: picked }) }),
				problem !== null && h.text.key("problem").style(s.problem).prop("role", "alert").children(problem),
			],
			footer: [
				existing === null && projectDraftWorthKeeping(draft) && Button(h, { label: "Save as draft", emphasis: "ghost", busy: busy === "keep", busyLabel: "Saving…", onPress: ProjectSheetMessage.PressedSaveDraft(), testID: "project-save-draft" }),
				existing !== null && Button(h, { label: "Move to trash", tone: "danger", emphasis: "ghost", busy: busy === "trash", busyLabel: "Moving…", onPress: ProjectSheetMessage.PressedTrash(), testID: "trash-project" }),
				Button(h, { label: existing === null ? "Create project" : "Save", tone: "accent", busy: busy === "save", busyLabel: "Saving…", onPress: ProjectSheetMessage.PressedSave(), testID: "save-project" }),
			],
		}))
	},
})

export const ProjectSheet = ProjectSheetNoDeps.pipe(Component.provide(Layer.mergeAll(SaveProject.layer, KeepProjectDraft.layer, TrashProject.layer, DefineProjectStatus.layer, AddProjectLabel.layer, GetWorkspace.layer, ListIssues.layer).pipe(Layer.provide(IssuesLive))))
