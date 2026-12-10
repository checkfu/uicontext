import { Command, Component, UiSchema } from "effect/ui"
import { Html, HtmlKeyboard } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { Avatar } from "../../../Avatar.ts"
import { Block, fromMarkdown, toMarkdown } from "../../../Blocks.ts"
import { Button } from "../../../Button.ts"
import { ColorDot } from "../../../ColorDot.ts"
import { Menu } from "../../../Menu.ts"
import { Checkbox } from "../../../Checkbox.ts"
import { Dialog, DialogBody } from "../../../Dialog.ts"
import { FormField, Input, Select, Textarea } from "../../../FormControls.ts"
import { DatePicker } from "../../../DatePicker.ts"
import { DatePeriod } from "../../../dates/Periods.ts"
import { only } from "../../../Emit.ts"
import { liveRegion, sx } from "../../../Sx.ts"
import { color, corner, font, space, stroke } from "../../../tokens.stylex.ts"
import { Label } from "../../../domain/Labels.ts"
import { blankProject, draftOf, formBlockerChoices, KeptProjectDraft, people, personName, Project, ProjectDraft, projectDraftWorthKeeping, projectProblem, ProjectStatus, ProjectStatusDef, projectStatusLabel, teams, activeTeams, emptyWorkspace, addMilestone, changeMilestone, removeMilestone, withPriority } from "../domain/Workspace.ts"
import { priorityOptions } from "../domain/Issue.ts"
import { Adding, addedLabel, addedStatus, kindOptions, NEW_STATUS, pickStatus, toggleIn, toggleLabel } from "../projectForm.ts"
import { issueKeysOf } from "../rich-text.ts"
import { IssuesLive } from "../services/Issues.ts"
import { AddProjectLabel, DefineProjectStatus, KeepProjectDraft, SaveProject, TrashProject } from "../writes.ts"
import { AsyncResult } from "effect/reactivity"
import { GetWorkspace } from "../queries/GetWorkspace.ts"
import { ListIssues } from "../queries/ListIssues.ts"
import { RichEditor } from "./RichEditor.ts"

// The project form, in a dialog: a new project from Projects, or an existing one's name, summary,
// description, status, lead, members, teams, dates, labels, milestones and the projects it waits on,
// from its page, with Move to trash. A new one with words in it can be put aside with Save as draft
// (Mod+Shift+S) and finished later from Drafts (`kept`). The rules are `projectProblem`'s, checked
// here as the form is saved and again by the service.
//
//   ProjectEditor(h, { key: "new-project", props: { project: null, projects, me: "kwame", now },
//     onEmit: { Saved: ({ id, name, created }) => …, Kept: () => …, Trashed: ({ id, name }) => …, Closed: () => … } })

export const ProjectEditorEvents = UiSchema.TaggedEnum({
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

/** a target can be a day, or the end of a month, quarter, half or year */
const targetSpans = ["day", "month", "quarter", "half", "year"] as const

const Field = Schema.Literals(["name", "summary", "status", "priority", "lead", "start", "target"])

export const ProjectEditorMessage = UiSchema.TaggedEnum({
	Edited: { field: Field, value: Schema.String },
	PickedTarget: { value: Schema.String, period: DatePeriod },
	ToggledTeam: { team: Schema.String, on: Schema.Boolean },
	ToggledLabel: { label: Schema.String, on: Schema.Boolean },
	ToggledMember: { person: Schema.String, on: Schema.Boolean },
	ToggledBlocker: { project: Schema.String, on: Schema.Boolean },
	UpdatedDescription: { blocks: Schema.Array(Block) },
	ClickedSaveDraft: {},
	SucceededKeep: { id: Schema.String },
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
	chips: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm },
	chip: { display: "inline-flex", alignItems: "center", gap: space.xs, minWidth: 0, maxWidth: "100%", fontSize: font.sm, color: color.fg },
	chipName: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	description: {
		minBlockSize: 72, paddingBlock: space.xs, paddingInline: space.sm, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.control,
		cursor: "text",
	},
})

/** Puts the form aside as a draft: the one it was reopened from, or a new one. */
const keepDraft = (kept: KeptProjectDraft | undefined, draft: ProjectDraft) =>
	KeepProjectDraft.make({ id: kept?.id ?? null, draft }).pipe(Command.map(({ id }) => ProjectEditorMessage.SucceededKeep({ id })))

export const ProjectEditorNoDeps = Html.component({
	name: "ProjectEditor",
	props: Schema.Struct({
		/** null for a new project */
		project: Schema.NullOr(Project),
		projects: Schema.Array(Project),
		/** who a new project's lead starts as */
		me: Schema.String,
		now: Schema.String,
		/** a new project put aside earlier, to finish */
		kept: Schema.optional(KeptProjectDraft),
	}),
	model: Schema.Struct({ draft: ProjectDraft, body: Schema.NullOr(Schema.Array(Block)), problem: Schema.NullOr(Schema.String), busy: Schema.NullOr(Schema.Literals(["save", "trash", "add", "keep"])), adding: Adding }),
	message: ProjectEditorMessage,
	events: ProjectEditorEvents,
	queries: { workspace: { query: GetWorkspace, args: () => ({}) }, issues: { query: ListIssues, args: () => ({}) } },
}).make({
	init: ($) => ({ draft: $.props.project !== null ? draftOf($.props.project) : $.props.kept?.draft ?? blankProject($.props.me, teams[0].id, $.props.now), body: null, problem: null, busy: null, adding: null }),
	update: {
		ToggledMember: ($, { person, on }) => $.evolve({ draft: (d) => ({ ...d, members: toggleIn(d.members ?? [], person, on) }), problem: null }),
		ToggledBlocker: ($, { project, on }) => $.evolve({ draft: (d) => ({ ...d, blockedBy: toggleIn(d.blockedBy ?? [], project, on) }), problem: null }),
		UpdatedDescription: ($, { blocks }) => $.evolve({ body: blocks, draft: (d) => ({ ...d, description: toMarkdown(blocks) }) }),
		ClickedSaveDraft: ($) => ($.props.project !== null || $.model.busy !== null || !projectDraftWorthKeeping($.model.draft) ? $.model : $.evolve({ busy: "keep" }).run(keepDraft($.props.kept, $.model.draft))),
		SucceededKeep: ($, { id }) => $.evolve({ busy: null }).emit(ProjectEditorEvents.Kept({ id })),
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
			const kept = id === null ? $.props.kept?.id : undefined
			return $.evolve({ busy: "save" }).run(SaveProject.make({ id, draft: $.model.draft, ...(kept === undefined ? {} : { kept }) }).pipe(Command.match({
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
		// a new project with words in it is kept as a draft on the way out, as a new issue is
		Closed: ($) => {
			if ($.model.busy !== null) return $.model
			return $.props.project !== null || !projectDraftWorthKeeping($.model.draft) ? $.emit(ProjectEditorEvents.Closed()) : $.evolve({ busy: "keep" }).run(keepDraft($.props.kept, $.model.draft))
		},
		SucceededSave: ($, { project }) => $.evolve({ busy: null }).emit(ProjectEditorEvents.Saved({ id: project.id, name: project.name, created: $.props.project === null })),
		SucceededTrash: ($) => $.evolve({ busy: null }).emit(ProjectEditorEvents.Trashed({ id: $.props.project?.id ?? "", name: $.props.project?.name ?? "" })),
		Failed: ($, { reason }) => $.evolve({ busy: null, problem: reason }),
	},
	view: (h, { draft, body, problem, busy, adding }) => {
		const existing = h.props.project
		const workspace = AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace)
		const issues = AsyncResult.getOrElse(h.queries.issues, () => [])
		const members = (draft.members ?? []).filter((m) => m !== draft.lead)
		const blockers = formBlockerChoices(workspace.projects, existing?.id ?? null)
		const blocking = blockers.filter((p) => draft.blockedBy?.includes(p.id) === true)
		const chipMenu = (key: string, label: string, picked: number, entries: ReadonlyArray<{ readonly value: string; readonly label: string; readonly checked: boolean }>, toggle: (value: string, on: boolean) => typeof ProjectEditorMessage.Type) => Menu(h, {
			key,
			props: {
				label: picked === 0 ? "Add" : "Change", size: "sm", title: label,
				...(entries.length > 7 ? { search: { placeholder: "Find…", empty: "Nothing matches" } } : {}),
				entries: entries.map((e) => ({ _tag: "Checkbox" as const, ...e })),
			},
			onEmit: only({ RequestedToggle: ({ value, checked }) => toggle(value, checked) }),
		})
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
			children: [DialogBody(h, [h.form.attrs({ id: "project-form", novalidate: "", ...sx(styles.form) }).on("submit", ProjectEditorMessage.Submitted(), { preventDefault: true })
				.on("keydown", HtmlKeyboard.shortcuts([{ key: "S", mod: true, shift: true, whileTyping: true, message: ProjectEditorMessage.ClickedSaveDraft() }]), { preventDefault: true }).children(
				FormField(h, { id: "project-name", label: "Name" }, (attrs) =>
					Input(h).attrs({ ...attrs, maxlength: "60", placeholder: "Offline mode", autofocus: "" }).value(draft.name).on("input", edit("name"))),
				FormField(h, { id: "project-summary", label: "Summary", optional: true }, (attrs) =>
					Textarea(h).attrs({ ...attrs, rows: "2", placeholder: "The outcome, in a sentence." }).value(draft.summary).on("input", edit("summary"))),
				FormField(h, { id: "project-description-label", label: "Description", optional: true }, () => h.div.attrs(sx(styles.description)).children(RichEditor(h, {
					key: "description",
					id: "project-description",
					label: "Description",
					blocks: body ?? startingBlocks(draft.description ?? ""),
					density: "compact",
					people,
					issues,
					teamKeys: issueKeysOf(issues),
					emptyPlaceholder: "The plan, the scope, what's out…",
					placeholder: "Type / for blocks, @ to mention",
					onChange: (blocks) => ProjectEditorMessage.UpdatedDescription({ blocks }),
				}))),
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
				FormField(h, { id: "project-members", label: "Members", group: true, optional: true }, (field) =>
					h.div.attrs({ role: "group", ...field, ...sx(styles.chips) }).children(
						...members.map((m) => h.span.key(m).attrs(sx(styles.chip)).children(Avatar(h, { id: m, name: personName(m), size: "xs", decorative: true }), h.span.attrs(sx(styles.chipName)).children(personName(m)))),
						chipMenu("members", "Members", members.length, people.filter((p) => p.id !== draft.lead).map((p) => ({ value: p.id, label: p.name, checked: members.includes(p.id) })), (person, on) => ProjectEditorMessage.ToggledMember({ person, on })),
					)),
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
				blockers.length > 0 && FormField(h, { id: "project-blocked-by", label: "Blocked by", group: true, optional: true }, (field) =>
					h.div.attrs({ role: "group", ...field, ...sx(styles.chips) }).children(
						...blocking.map((p) => h.span.key(p.id).attrs(sx(styles.chip)).children(ColorDot(h, { color: p.color, shape: "square" }), h.span.attrs(sx(styles.chipName)).children(p.name))),
						chipMenu("blocked-by", "Blocked by", blocking.length, blockers.map((p) => ({ value: p.id, label: p.name, checked: blocking.includes(p) })), (project, on) => ProjectEditorMessage.ToggledBlocker({ project, on })),
					)),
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
				existing === null && projectDraftWorthKeeping(draft) && Button(h, { emphasis: "ghost" }).attrs({ type: "button", title: "Save as draft (Mod+Shift+S)", "aria-keyshortcuts": "Control+Shift+S Meta+Shift+S", "aria-busy": busy === "keep" ? "true" : undefined })
					.on("click", ProjectEditorMessage.ClickedSaveDraft()).children(busy === "keep" ? "Saving…" : "Save as draft"),
				h.span.attrs({ "aria-hidden": "true", ...sx(styles.spacer) }),
				Button(h).attr("type", "button").on("click", ProjectEditorMessage.Closed()).children("Cancel"),
				Button(h, { tone: "primary" }).attrs({ type: "submit", form: "project-form", "aria-busy": busy === "save" ? "true" : undefined })
					.children(busy === "save" ? "Saving…" : existing === null ? "Create project" : "Save"),
			],
		})
	},
})

export const ProjectEditor = ProjectEditorNoDeps.pipe(Component.provide(Layer.mergeAll(SaveProject.layer, KeepProjectDraft.layer, TrashProject.layer, DefineProjectStatus.layer, AddProjectLabel.layer, GetWorkspace.layer, ListIssues.layer).pipe(Layer.provide(IssuesLive))))
