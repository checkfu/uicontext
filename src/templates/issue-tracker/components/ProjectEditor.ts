import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { Button } from "../../../Button.ts"
import { Checkbox } from "../../../Checkbox.ts"
import { Dialog, DialogBody } from "../../../Dialog.ts"
import { FormField, Input, Select, Textarea } from "../../../FormControls.ts"
import { liveRegion, sx } from "../../../Sx.ts"
import { color, font, space } from "../../../tokens.stylex.ts"
import { blankProject, draftOf, people, Project, ProjectDraft, projectProblem, ProjectStatus, projectStatusLabel, teams, activeTeams, emptyWorkspace } from "../domain/Workspace.ts"
import { IssuesLive } from "../services/Issues.ts"
import { SaveProject, TrashProject } from "../writes.ts"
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

const Field = Schema.Literals(["name", "summary", "status", "lead", "start", "target"])

export const ProjectEditorMessage = UiSchema.TaggedEnum({
	Edited: { field: Field, value: Schema.String },
	ToggledTeam: { team: Schema.String, on: Schema.Boolean },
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
	model: Schema.Struct({ draft: ProjectDraft, problem: Schema.NullOr(Schema.String), busy: Schema.NullOr(Schema.Literals(["save", "trash"])) }),
	message: ProjectEditorMessage,
	events: ProjectEditorEvents,
	queries: { workspace: { query: GetWorkspace, args: () => ({}) } },
}).make({
	init: ($) => ({ draft: $.props.project === null ? blankProject($.props.me, teams[0].id, $.props.now) : draftOf($.props.project), problem: null, busy: null }),
	update: {
		Edited: ($, { field, value }) => $.evolve({ draft: (d) => ({ ...d, [field]: field === "status" ? Schema.decodeUnknownSync(ProjectStatus)(value) : value }), problem: null }),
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
	view: (h, { draft, problem, busy }) => {
		const existing = h.props.project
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
						Select(h).attrs(attrs).value(draft.status).on("change", edit("status")).children(
							...ProjectStatus.literals.map((s) => h.option.key(s).attrs({ value: s }).children(projectStatusLabel[s])))),
					FormField(h, { id: "project-lead", label: "Lead" }, (attrs) =>
						Select(h).attrs(attrs).value(draft.lead).on("change", edit("lead")).children(
							...people.map((p) => h.option.key(p.id).attrs({ value: p.id }).children(p.name)))),
				),
				h.div.attrs(sx(styles.pair)).children(
					FormField(h, { id: "project-start", label: "Start" }, (attrs) =>
						Input(h).attrs({ ...attrs, type: "date" }).value(draft.start).on("input", edit("start"))),
					FormField(h, { id: "project-target", label: "Target" }, (attrs) =>
						Input(h).attrs({ ...attrs, type: "date", min: draft.start }).value(draft.target).on("input", edit("target"))),
				),
				FormField(h, { id: "project-teams", label: "Teams", group: true }, (field) =>
					h.div.attrs({ role: "group", ...field, ...sx(styles.teams) }).children(...activeTeams(AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace)).map((t) =>
						h.span.key(t.id).children(Checkbox(h, { key: t.id, label: t.name, checked: draft.teams.includes(t.id), onToggle: (on) => ProjectEditorMessage.ToggledTeam({ team: t.id, on }) }))))),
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

export const ProjectEditor = ProjectEditorNoDeps.pipe(Component.provide(Layer.mergeAll(SaveProject.layer, TrashProject.layer, GetWorkspace.layer).pipe(Layer.provide(IssuesLive))))
