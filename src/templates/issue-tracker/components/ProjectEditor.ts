import { Command, Component, UiSchema } from "effect/ui"
import { Html, HtmlKeyboard } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { Button } from "../../../Button.ts"
import { Checkbox } from "../../../Checkbox.ts"
import { Dialog, DialogBody } from "../../../Dialog.ts"
import { FormField, Input, Select, Textarea } from "../../../FormControls.ts"
import { DatePicker } from "../../../DatePicker.ts"
import { DatePeriod } from "../../../dates/Periods.ts"
import { only } from "../../../Emit.ts"
import { liveRegion, sx } from "../../../Sx.ts"
import { color, font, space } from "../../../tokens.stylex.ts"
import { Label } from "../../../domain/Labels.ts"
import { blankProject, draftOf, people, Project, ProjectDraft, projectProblem, ProjectStatus, ProjectStatusDef, projectStatusLabel, teams, activeTeams, emptyWorkspace, addMilestone, changeMilestone, removeMilestone, withPriority } from "../domain/Workspace.ts"
import { priorityOptions } from "../domain/Issue.ts"
import { Adding, addedLabel, addedStatus, kindOptions, NEW_STATUS, pickStatus, toggleLabel } from "../projectForm.ts"
import { IssuesLive } from "../services/Issues.ts"
import { AddProjectLabel, DefineProjectStatus, SaveProject, TrashProject } from "../writes.ts"
import { AsyncResult } from "effect/reactivity"
import { GetWorkspace } from "../queries/GetWorkspace.ts"

// The project form, in a dialog: a new project from Projects, or an existing one's name, summary,
// status, lead, teams and dates from its page, with Move to trash. The rules are `projectProblem`'s,
// checked here as the form is saved and again by the service.
//
//   ProjectEditor(h, { key: "new-project", props: { project: null, projects, me: "kwame", now },
//     onEmit: { Saved: ({ id, name, created }) => …, Trashed: ({ id, name }) => …, Closed: () => … } })

export const ProjectEditorEvents = UiSchema.TaggedEnum({
	Saved: { id: Schema.String, name: Schema.String, created: Schema.Boolean },
	Trashed: { id: Schema.String, name: Schema.String },
	Closed: {},
})

/** a target can be a day, or the end of a month, quarter, half or year */
const targetSpans = ["day", "month", "quarter", "half", "year"] as const

const Field = Schema.Literals(["name", "summary", "status", "priority", "lead", "start", "target"])

export const ProjectEditorMessage = UiSchema.TaggedEnum({
	Edited: { field: Field, value: Schema.String },
	PickedTarget: { value: Schema.String, period: DatePeriod },
	ToggledTeam: { team: Schema.String, on: Schema.Boolean },
	ToggledLabel: { label: Schema.String, on: Schema.Boolean },
	ClickedNewLabel: {},
	ClickedAddMilestone: {},
	EditedMilestone: { at: Schema.Number, name: Schema.String },
	PickedMilestoneDate: { at: Schema.Number, target: Schema.String },
	ClickedRemoveMilestone: { at: Schema.Number },
	EditedNewName: { name: Schema.String },
	PickedNewKind: { category: ProjectStatus },
	ClickedAdd: {},
	ClickedCancelNew: {},
	AddedStatus: { status: ProjectStatusDef },
	AddedLabel: { label: Label },
	Submitted: {},
	ClickedTrash: {},
	Closed: {},
	SucceededSave: { project: Project },
	SucceededTrash: {},
	Failed: { reason: Schema.String },
})

const styles = stylex.create({
	form: { display: "grid", gap: space.md },
	pair: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: space.md },
	teams: { display: "flex", flexWrap: "wrap", gap: space.lg },
	problem: { margin: 0, color: color.danger, fontSize: font.sm },
	spacer: { flexGrow: 1 },
	adding: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm },
	milestones: { display: "grid", gap: space.sm, justifyItems: "start" },
	milestone: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm, width: "100%" },
	grow: { flexGrow: 1, flexShrink: 1, flexBasis: "160px", minWidth: 0 },
})

export const ProjectEditorNoDeps = Html.component({
	name: "ProjectEditor",
	props: Schema.Struct({
		/** null for a new project */
		project: Schema.NullOr(Project),
		projects: Schema.Array(Project),
		/** who a new project's lead starts as */
		me: Schema.String,
		now: Schema.String,
	}),
	model: Schema.Struct({ draft: ProjectDraft, problem: Schema.NullOr(Schema.String), busy: Schema.NullOr(Schema.Literals(["save", "trash", "add"])), adding: Adding }),
	message: ProjectEditorMessage,
	events: ProjectEditorEvents,
	queries: { workspace: { query: GetWorkspace, args: () => ({}) } },
}).make({
	init: ($) => ({ draft: $.props.project === null ? blankProject($.props.me, teams[0].id, $.props.now) : draftOf($.props.project), problem: null, busy: null, adding: null }),
	update: {
		Edited: ($, { field, value }) => {
			if (field === "priority") return $.evolve({ draft: (d) => withPriority(d, value), problem: null })
			if (field !== "status") return $.evolve({ draft: (d) => ({ ...d, [field]: value }), problem: null })
			const picked = pickStatus($.model.draft, AsyncResult.getOrElse($.queries.workspace, () => emptyWorkspace).projectStatuses, value)
			return $.evolve({ draft: picked.draft, adding: picked.adding ?? $.model.adding, problem: null })
		},
		PickedTarget: ($, { value, period }) => $.evolve({ draft: (d) => ({ ...d, target: value, targetPeriod: period }), problem: null }),
		ToggledLabel: ($, { label, on }) => $.evolve({ draft: (d) => toggleLabel(d, label, on), problem: null }),
		ClickedAddMilestone: ($) => $.evolve({ draft: addMilestone, problem: null }),
		EditedMilestone: ($, { at, name }) => $.evolve({ draft: (d) => changeMilestone(d, at, { name }), problem: null }),
		PickedMilestoneDate: ($, { at, target }) => $.evolve({ draft: (d) => changeMilestone(d, at, { target }), problem: null }),
		ClickedRemoveMilestone: ($, { at }) => $.evolve({ draft: (d) => removeMilestone(d, at), problem: null }),
		ClickedNewLabel: ($) => $.evolve({ adding: { kind: "label", name: "", category: $.model.draft.status }, problem: null }),
		EditedNewName: ($, { name }) => ($.model.adding === null ? $.model : $.evolve({ adding: { ...$.model.adding, name }, problem: null })),
		PickedNewKind: ($, { category }) => ($.model.adding === null ? $.model : $.evolve({ adding: { ...$.model.adding, category } })),
		ClickedCancelNew: ($) => ($.model.busy === "add" ? $.model : $.evolve({ adding: null, problem: null })),
		ClickedAdd: ($) => {
			const adding = $.model.adding
			if (adding === null || $.model.busy !== null) return $.model
			const failed = ({ reason }: { readonly reason: string }) => ProjectEditorMessage.Failed({ reason })
			return $.evolve({ busy: "add" }).run(adding.kind === "status"
				? DefineProjectStatus.make({ name: adding.name, category: adding.category }).pipe(Command.match({ onSuccess: (status) => ProjectEditorMessage.AddedStatus({ status }), onFailure: failed }))
				: AddProjectLabel.make({ name: adding.name }).pipe(Command.match({ onSuccess: (label) => ProjectEditorMessage.AddedLabel({ label }), onFailure: failed })))
		},
		AddedStatus: ($, { status }) => $.evolve({ busy: null, adding: null, draft: (d) => addedStatus(d, status) }),
		AddedLabel: ($, { label }) => $.evolve({ busy: null, adding: null, draft: (d) => addedLabel(d, label) }),
		ToggledTeam: ($, { team, on }) => $.evolve({ draft: (d) => ({ ...d, teams: on ? [...d.teams.filter((t) => t !== team), team] : d.teams.filter((t) => t !== team) }), problem: null }),
		Submitted: ($) => {
			if ($.model.busy !== null) return $.model
			const id = $.props.project?.id ?? null
			const problem = projectProblem($.model.draft, $.props.projects, id)
			if (problem !== null) return $.evolve({ problem })
			return $.evolve({ busy: "save" }).run(SaveProject.make({ id, draft: $.model.draft }).pipe(Command.match({
				onSuccess: (project) => ProjectEditorMessage.SucceededSave({ project }),
				onFailure: ({ reason }) => ProjectEditorMessage.Failed({ reason }),
			})))
		},
		ClickedTrash: ($) => {
			const project = $.props.project
			if (project === null || $.model.busy !== null) return $.model
			return $.evolve({ busy: "trash" }).run(TrashProject.make({ id: project.id, trashed: true }).pipe(Command.match({
				onSuccess: () => ProjectEditorMessage.SucceededTrash(),
				onFailure: ({ reason }) => ProjectEditorMessage.Failed({ reason }),
			})))
		},
		Closed: ($) => ($.model.busy !== null ? $.model : $.emit(ProjectEditorEvents.Closed())),
		SucceededSave: ($, { project }) => $.evolve({ busy: null }).emit(ProjectEditorEvents.Saved({ id: project.id, name: project.name, created: $.props.project === null })),
		SucceededTrash: ($) => $.evolve({ busy: null }).emit(ProjectEditorEvents.Trashed({ id: $.props.project?.id ?? "", name: $.props.project?.name ?? "" })),
		Failed: ($, { reason }) => $.evolve({ busy: null, problem: reason }),
	},
	view: (h, { draft, problem, busy, adding }) => {
		const existing = h.props.project
		const workspace = AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace)
		const naming = adding !== null && h.div.attrs(sx(styles.adding)).children(
			Input(h, { size: "sm", style: styles.grow })
				.attrs({ type: "text", "aria-label": adding.kind === "status" ? "New status name" : "New label name", placeholder: adding.kind === "status" ? "In review" : "Revenue", maxlength: "40", autofocus: "" })
				.value(adding.name)
				.on("input", ({ value }) => ProjectEditorMessage.EditedNewName({ name: value }))
				// Enter adds it here rather than saving the whole form
				.on("keydown", HtmlKeyboard.shortcuts([
					{ key: "Enter", whileTyping: true, message: ProjectEditorMessage.ClickedAdd() },
					{ key: "Escape", whileTyping: true, message: ProjectEditorMessage.ClickedCancelNew() },
				]), { preventDefault: true }),
			adding.kind === "status" && Select(h).attrs({ "aria-label": "Kind" }).value(adding.category)
				.on("change", ({ value }) => ProjectEditorMessage.PickedNewKind({ category: Schema.decodeUnknownSync(ProjectStatus)(value) }))
				.children(...kindOptions.map((o) => h.option.key(o.value).attrs({ value: o.value }).children(o.label))),
			Button(h, { size: "sm", tone: "primary" }).attrs({ type: "button", "aria-busy": busy === "add" ? "true" : undefined }).on("click", ProjectEditorMessage.ClickedAdd()).children(adding.kind === "status" ? "Add status" : "Add label"),
			Button(h, { size: "sm", emphasis: "ghost" }).attr("type", "button").on("click", ProjectEditorMessage.ClickedCancelNew()).children("Cancel"),
		)
		const edit = (field: typeof Field.Type) => ({ value }: { readonly value: string }) => ProjectEditorMessage.Edited({ field, value })
		return Dialog(h, {
			open: true,
			title: existing === null ? "New project" : `Edit ${existing.name}`,
			onOpenChange: () => ProjectEditorMessage.Closed(),
			children: [DialogBody(h, [h.form.attrs({ id: "project-form", novalidate: "", ...sx(styles.form) }).on("submit", ProjectEditorMessage.Submitted(), { preventDefault: true }).children(
				FormField(h, { id: "project-name", label: "Name" }, (attrs) =>
					Input(h).attrs({ ...attrs, maxlength: "60", placeholder: "Offline mode", autofocus: "" }).value(draft.name).on("input", edit("name"))),
				FormField(h, { id: "project-summary", label: "Summary", optional: true }, (attrs) =>
					Textarea(h).attrs({ ...attrs, rows: "2", placeholder: "The outcome, in a sentence." }).value(draft.summary).on("input", edit("summary"))),
				h.div.attrs(sx(styles.pair)).children(
					FormField(h, { id: "project-status", label: "Status" }, (attrs) =>
						Select(h).attrs(attrs).value(draft.statusId ?? draft.status).on("change", edit("status")).children(
							// grouped by kind, so a named status says what it counts as
							...ProjectStatus.literals.map((kind) => h.optgroup.key(kind).attrs({ label: projectStatusLabel[kind] }).children(
								...workspace.projectStatuses.filter((st) => st.category === kind).map((st) => h.option.key(st.id).attrs({ value: st.id }).children(st.name)))),
							h.option.key(NEW_STATUS).attrs({ value: NEW_STATUS }).children("New status…"))),
					FormField(h, { id: "project-priority", label: "Priority" }, (attrs) =>
						Select(h).attrs(attrs).value(draft.priority ?? "").on("change", edit("priority")).children(
							h.option.key("none").attrs({ value: "" }).children("No priority"),
							...priorityOptions.map((o) => h.option.key(o.value).attrs({ value: o.value }).children(o.label)))),
					FormField(h, { id: "project-lead", label: "Lead" }, (attrs) =>
						Select(h).attrs(attrs).value(draft.lead).on("change", edit("lead")).children(
							...people.map((p) => h.option.key(p.id).attrs({ value: p.id }).children(p.name)))),
				),
				h.div.attrs(sx(styles.pair)).children(
					DatePicker(h, {
						key: "start",
						props: { label: "Start", value: draft.start, today: h.props.now.slice(0, 10), clearable: false },
						onEmit: only({ RequestedChange: ({ value }) => (value === null ? undefined : ProjectEditorMessage.Edited({ field: "start", value })) }),
					}),
					DatePicker(h, {
						key: "target",
						props: { label: "Target", value: draft.target, today: h.props.now.slice(0, 10), min: draft.start, clearable: false, periods: targetSpans, period: draft.targetPeriod ?? "day" },
						onEmit: only({ RequestedChange: ({ value, period }) => (value === null ? undefined : ProjectEditorMessage.PickedTarget({ value, period: period ?? "day" })) }),
					}),
				),
				FormField(h, { id: "project-teams", label: "Teams", group: true }, (field) =>
					h.div.attrs({ role: "group", ...field, ...sx(styles.teams) }).children(...activeTeams(AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace)).map((t) =>
						h.span.key(t.id).children(Checkbox(h, { key: t.id, label: t.name, checked: draft.teams.includes(t.id), onToggle: (on) => ProjectEditorMessage.ToggledTeam({ team: t.id, on }) }))))),
				adding?.kind === "status" && naming,
				FormField(h, { id: "project-labels", label: "Labels", group: true, optional: true }, (field) =>
					h.div.attrs({ role: "group", ...field, ...sx(styles.teams) }).children(
						...workspace.projectLabels.labels.map((l) => h.span.key(l.id).children(Checkbox(h, { key: `label-${l.id}`, label: l.name, checked: draft.labels?.includes(l.id) === true, onToggle: (on) => ProjectEditorMessage.ToggledLabel({ label: l.id, on }) }))),
						adding?.kind !== "label" && Button(h, { size: "sm", emphasis: "ghost" }).attr("type", "button").on("click", ProjectEditorMessage.ClickedNewLabel()).children("New label"),
					)),
				adding?.kind === "label" && naming,
				FormField(h, { id: "project-milestones", label: "Milestones", group: true, optional: true }, (field) =>
					h.div.attrs({ role: "group", ...field, ...sx(styles.milestones) }).children(
						...(draft.milestones ?? []).map((m, at) => h.div.key(m.id ?? `at-${at}`).attrs(sx(styles.milestone)).children(
							Input(h, { size: "sm", style: styles.grow }).attrs({ type: "text", "aria-label": `Milestone ${at + 1} name`, placeholder: "Beta", maxlength: "40" })
								.value(m.name).on("input", ({ value }) => ProjectEditorMessage.EditedMilestone({ at, name: value })),
							DatePicker(h, {
								key: `milestone-${m.id ?? at}`,
								props: { label: `Milestone ${at + 1} date`, hideLabel: true, value: m.target, today: h.props.now.slice(0, 10), min: draft.start, clearable: false },
								onEmit: only({ RequestedChange: ({ value }) => (value === null ? undefined : ProjectEditorMessage.PickedMilestoneDate({ at, target: value })) }),
							}),
							Button(h, { size: "sm", emphasis: "ghost", iconOnly: true }).attrs({ type: "button", "aria-label": m.name.trim() === "" ? `Remove milestone ${at + 1}` : `Remove ${m.name.trim()}` })
								.on("click", ProjectEditorMessage.ClickedRemoveMilestone({ at })).children("×"),
						)),
						h.span.children(Button(h, { size: "sm", emphasis: "ghost" }).attr("type", "button").on("click", ProjectEditorMessage.ClickedAddMilestone()).children("Add milestone")),
					)),
				h.p.attrs({ role: "alert", ...sx(liveRegion.quiet, styles.problem) }).children(problem),
			)])],
			footer: [
				existing !== null && Button(h, { tone: "danger", emphasis: "ghost" }).attrs({ type: "button", "aria-busy": busy === "trash" ? "true" : undefined }).on("click", ProjectEditorMessage.ClickedTrash())
					.children(busy === "trash" ? "Moving…" : "Move to trash"),
				existing !== null && h.span.attrs({ "aria-hidden": "true", ...sx(styles.spacer) }),
				Button(h).attr("type", "button").on("click", ProjectEditorMessage.Closed()).children("Cancel"),
				Button(h, { tone: "primary" }).attrs({ type: "submit", form: "project-form", "aria-busy": busy === "save" ? "true" : undefined })
					.children(busy === "save" ? "Saving…" : existing === null ? "Create project" : "Save"),
			],
		})
	},
})

export const ProjectEditor = ProjectEditorNoDeps.pipe(Component.provide(Layer.mergeAll(SaveProject.layer, TrashProject.layer, DefineProjectStatus.layer, AddProjectLabel.layer, GetWorkspace.layer).pipe(Layer.provide(IssuesLive))))
