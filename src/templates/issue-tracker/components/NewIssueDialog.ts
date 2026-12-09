import { Command, Component, UiSchema } from "effect/ui"
import { settledText } from "../../../domain/Similarity.ts"
import { SimilarList } from "../../../SimilarList.ts"
import { similarIssues } from "../domain/Similar.ts"
import { Html, HtmlCommand, HtmlKeyboard } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Button } from "../../../Button.ts"
import { Dialog, DialogBody } from "../../../Dialog.ts"
import { type Property, Value } from "../../../domain/Record.ts"
import { Block, fromMarkdown, toMarkdown } from "../../../Blocks.ts"
import { FormField, Input } from "../../../FormControls.ts"
import { RichEditor } from "./RichEditor.ts"
import { issueKeysOf } from "../rich-text.ts"
import { Kbd } from "../../../Kbd.ts"
import { Menu, type MenuEntry } from "../../../Menu.ts"
import { sx } from "../../../Sx.ts"
import { Switch } from "../../../Switch.ts"
import { SegmentedControl } from "../../../SegmentedControl.ts"
import { formatCount } from "../../../domain/Format.ts"
import { CreateWithAi } from "./CreateWithAi.ts"
import { showToast, ToastProvider } from "../../../Toast.ts"
import { color, corner, space, stroke } from "../../../tokens.stylex.ts"
import { issueFieldsFor, IssuesTag, members } from "../domain/Issue.ts"
import { emptyWorkspace } from "../domain/Workspace.ts"
import { type IssueTemplate, templatesFor } from "../domain/Team.ts"
import { applyTemplate } from "../issueTemplates.ts"
import { categoryOf, type WorkflowState } from "../../../domain/Workflow.ts"
import { GetWorkspace } from "../queries/GetWorkspace.ts"
import { ListIssues } from "../queries/ListIssues.ts"
import { Issues, IssuesLive } from "../services/Issues.ts"
import { only } from "../../../Emit.ts"
import { localeSource } from "../../../Locale.ts"

/** A template's Markdown as blocks, with the same ids each time it's drawn. */
const startingBlocks = (markdown: string) => {
	let n = 0
	return fromMarkdown(markdown, () => `new-issue-b${n++}`)
}

// The new-issue dialog: a title, a rich description, and a chip per property (team, status,
// priority, assignee, estimate, cycle, project, labels). Mod+Enter creates from anywhere in it;
// "Create more" keeps it open for the next one. The success waits for the issue list to refetch, so
// "Created" never shows before the list has the issue. It mounts fresh each time it opens, starting from
// the values it's given (the group a + was in, the cycle or project on screen).

export const NewIssueDialogMessage = UiSchema.TaggedEnum({
	UpdatedTitle: { title: Schema.String },
	UpdatedDescription: { blocks: Schema.Array(Block) },
	PickedChipValue: { key: Schema.String, value: Schema.String },
	PickedTemplate: { id: Schema.String },
	ToggledLabel: { value: Schema.String, checked: Schema.Boolean },
	ToggledCreateMore: { on: Schema.Boolean },
	SubmittedIssue: {},
	SucceededCreateDraftIssue: { id: Schema.String },
	FailedCreateDraftIssue: { reason: Schema.String },
	ClickedCancel: {},
	PickedMode: { mode: Schema.Literals(["write", "ai"]) },
	CreatedWithAi: { keys: Schema.Array(Schema.String) },
})
type NewIssueDialogMessage = typeof NewIssueDialogMessage.Type

export const NewIssueDialogEvents = UiSchema.TaggedEnum({
	/** an issue was created; `more` when the dialog stays open for the next */
	RequestedCreate: { id: Schema.String, more: Schema.Boolean },
	RequestedClose: {},
})

export class CreateDraftIssue extends Command.Service<CreateDraftIssue>()("issue-tracker/CreateDraftIssue", {
	args: { title: Schema.String, values: Schema.Record(Schema.String, Value), description: Schema.optional(Schema.String) },
	success: NewIssueDialogMessage,
	invalidates: () => [IssuesTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => (issue) =>
		issues.create(issue).pipe(Effect.match({
			onSuccess: ({ id }) => NewIssueDialogMessage.SucceededCreateDraftIssue({ id }),
			onFailure: ({ reason }) => NewIssueDialogMessage.FailedCreateDraftIssue({ reason }),
		}))))
}

const Title = Html.ref("NewIssueDialog.title", "input")
const silent = () => Component.noop

const styles = stylex.create({
	body: { display: "grid", gap: space.lg },
	description: {
		minBlockSize: 96, paddingBlock: space.xs, paddingInline: space.sm, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.control,
		cursor: "text",
	},
	chips: { display: "flex", flexWrap: "wrap", gap: space.sm },
	more: { marginInlineEnd: "auto", display: "flex", alignItems: "center" },
})

const NONE = ":none"
/** The properties the chips set, in order; labels come last, as a checklist. */
const chipFields = ["team", "status", "priority", "assignee", "estimate", "cycle", "project"] as const

const NewIssueDialogModel = Schema.Struct({
	title: Schema.String,
	description: Schema.String,
	/** the description's blocks as typed; null shows `description` (a template's Markdown) afresh */
	body: Schema.NullOr(Schema.Array(Block)),
	/** a new start for the description's editor: a template applied, or the last issue posted */
	fresh: Schema.Number,
	values: Schema.Record(Schema.String, Value),
	/** the template it started from */
	template: Schema.NullOr(Schema.String),
	createMore: Schema.Boolean,
	/** writing it by hand, or handing the AI what you have */
	mode: Schema.Literals(["write", "ai"]),
	/** where the form stands: being edited, sent and waiting, or refused with why */
	status: UiSchema.TaggedEnum({ Editing: {}, Sending: {}, Refused: { reason: Schema.String } }),
})

export const NewIssueDialogNoDeps = Html.component({
	name: "NewIssueDialog",
	props: Schema.Struct({ initialValues: Schema.Record(Schema.String, Value) }),
	model: NewIssueDialogModel,
	message: NewIssueDialogMessage,
	events: NewIssueDialogEvents,
	queries: {
		issues: { query: ListIssues, args: () => ({}) },
		workspace: { query: GetWorkspace, args: () => ({}) },
	},
	reads: { locale: localeSource, toast: { provider: ToastProvider, optional: true } },
	restore: false,
}).make({
	init: ($) => ({ title: "", description: "", body: null, fresh: 0, values: $.props.initialValues, template: null, createMore: false, mode: "write" as const, status: { _tag: "Editing" as const } }),
	update: {
		UpdatedTitle: ($, { title }) => $.evolve({ title, status: (s) => (s._tag === "Refused" ? { _tag: "Editing" as const } : s) }),
		UpdatedDescription: ($, { blocks }) => $.evolve({ body: blocks, description: toMarkdown(blocks) }),
		PickedChipValue: ($, { key, value }) => $.evolve({ values: (v) => ({ ...v, [key]: value === NONE ? null : value }) }),
		PickedTemplate: ($, { id }) => {
			const { templates } = AsyncResult.getOrElse($.queries.workspace, () => emptyWorkspace)
			const next = templates.find((t) => t.id === id)
			const applied = applyTemplate($.model, templates.find((t) => t.id === $.model.template), next)
			return $.evolve({ ...applied, template: next?.id ?? null, ...(applied.description === $.model.description ? {} : { body: null, fresh: $.model.fresh + 1 }) })
		},
		ToggledLabel: ($, { value, checked }) => $.evolve({ values: (v) => {
			const labels = Array.isArray(v["labels"]) ? v["labels"] : []
			return { ...v, labels: checked ? [...labels.filter((l) => l !== value), value] : labels.filter((l) => l !== value) }
		} }),
		ToggledCreateMore: ($, { on }) => $.evolve({ createMore: on }),
		SubmittedIssue: ($) => {
			if ($.model.status._tag === "Sending" || $.model.mode === "ai") return $.model
			if ($.model.title.trim() === "") return $.evolve({ status: { _tag: "Refused", reason: "Give the issue a title." } })
			return $.evolve({ status: { _tag: "Sending" } }).run(CreateDraftIssue.make({ title: $.model.title, values: $.model.values, description: $.model.description }).pipe(Command.afterRefetch("3 seconds")))
		},
		SucceededCreateDraftIssue: ($, { id }) => {
			// the next one starts from the same template
			const template = AsyncResult.getOrElse($.queries.workspace, () => emptyWorkspace).templates.find((t) => t.id === $.model.template)
			const posted = $.evolve({ status: { _tag: "Editing" }, title: template?.title ?? "", description: template?.description ?? "", body: null, fresh: $.model.fresh + 1 })
				.send(ToastProvider, showToast({ id: `created:${id}`, title: `Created ${id}`, variant: "success" }))
				.emit(NewIssueDialogEvents.RequestedCreate({ id, more: $.model.createMore }))
			return $.model.createMore ? posted.run(HtmlCommand.focus(Title, silent)) : posted
		},
		FailedCreateDraftIssue: ($, { reason }) => $.evolve({ status: { _tag: "Refused", reason } }),
		ClickedCancel: ($) => $.emit(NewIssueDialogEvents.RequestedClose()),
		PickedMode: ($, { mode }) => $.evolve({ mode }),
		CreatedWithAi: ($, { keys }) => $.send(ToastProvider, showToast({ id: `created:${keys.join(",")}`, title: keys.length === 1 ? `Created ${keys[0]} in triage` : `Created ${formatCount(keys.length, "issue")} in triage`, variant: "success" })),
	},
	view: (h, model) => {
		const workspace = AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace)
		const issues = AsyncResult.getOrElse(h.queries.issues, () => [])
		const fields = issueFieldsFor(workspace, issues)
		return Dialog(h, { open: true, title: "New issue", onSubmit: NewIssueDialogMessage.SubmittedIssue(), size: "md", onOpenChange: () => NewIssueDialogMessage.ClickedCancel(), children: [
			DialogBody(h, [h.div.attrs(sx(styles.body)).children(
						SegmentedControl(h, { key: "mode", label: "How", size: "sm", value: model.mode, options: [{ value: "write", label: "Write it" }, { value: "ai", label: "Create with AI" }], onChange: (mode) => NewIssueDialogMessage.PickedMode({ mode: mode === "ai" ? "ai" : "write" }) }),
						model.mode === "ai" && CreateWithAi(h, { key: "ai", props: { team: typeof model.values["team"] === "string" ? model.values["team"] : (workspace.teams[0]?.id ?? "web") }, onEmit: { Created: ({ keys }) => NewIssueDialogMessage.CreatedWithAi({ keys }), Opened: () => NewIssueDialogMessage.ClickedCancel() } }),
						model.mode === "write" && [
						FormField(h, { id: "new-issue-title", label: "Title", ...(model.status._tag === "Refused" ? { error: model.status.reason } : {}) }, (attrs) =>
							Input(h).ref(Title).attrs({ ...attrs, autofocus: "", autocomplete: "off", placeholder: "Issue title" })
								.value(model.title).on("input", ({ value }) => NewIssueDialogMessage.UpdatedTitle({ title: value }))),
						FormField(h, { id: "new-issue-description-label", label: "Description" }, () => h.div.attrs(sx(styles.description)).children(RichEditor(h, {
							key: `description:${model.fresh}`,
							id: "new-issue-description",
							label: "Description",
							blocks: model.body ?? startingBlocks(model.description),
							density: "compact",
							people: members,
							issues,
							teamKeys: issueKeysOf(issues),
							emptyPlaceholder: "Add a description…",
							placeholder: "Type / for blocks, @ to mention",
							onChange: (blocks) => NewIssueDialogMessage.UpdatedDescription({ blocks }),
						}))),
						// likely duplicates, from the words typed so far
						SimilarList(h, { items: similarIssues(issues, workspace.states, settledText(model.title), model.description) }),
						h.div.attrs({ role: "group", "aria-label": "Fields", ...sx(styles.chips) }).children(
							TemplateChip(h, templatesFor(workspace.templates, model.values["team"]), model.template),
							...chipFields.map((key) => Chip(h, fields, key, model.values, workspace.states)),
							LabelsChip(h, fields, model.values),
						),
						],
					)]),
		],
		footer: model.mode === "ai" ? [Button(h).attr("type", "button").on("click", NewIssueDialogMessage.ClickedCancel()).children("Done")] : [
					h.div.attrs(sx(styles.more)).children(Switch(h, {
						checked: model.createMore, size: "sm", label: "Create more",
						onToggle: (on) => NewIssueDialogMessage.ToggledCreateMore({ on }),
					})),
					Button(h).attr("type", "button").on("click", NewIssueDialogMessage.ClickedCancel()).children("Cancel"),
					Button(h, { tone: "primary" }).attrs({ type: "submit", "aria-keyshortcuts": "Meta+Enter Control+Enter" })
						.children("Create issue", Kbd(h, "mod+enter", { size: "sm", tone: "inherit" })),
				] })
	},
})

/** One property's chip: a menu of its choices, the current one checked. */
const Chip = (h: Html.H<NewIssueDialogMessage>, fields: ReadonlyArray<Property>, key: string, values: Readonly<Record<string, Value>>, states: ReadonlyArray<WorkflowState>) => {
	const field = fields.find((f) => f.key === key)
	if (field === undefined) return null
	const current = values[key] ?? null
	const chosen = field.options?.find((o) => o.value === current)?.label ?? field.empty ?? `No ${field.label.toLowerCase()}`
	return Menu(h, {
		key: `chip:${key}`,
		props: {
			label: `${field.label}: ${chosen}`,
			size: "sm",
			entries: [{
			_tag: "Radio", group: key, label: field.label, value: current === null ? NONE : String(current),
			options: [
				...(key === "team" || key === "status" ? [] : [{ value: NONE, label: field.empty ?? `No ${field.label.toLowerCase()}` }]),
				// new work skips triage: that's for what arrives from outside
				...(field.options ?? []).filter((o) => !(key === "status" && categoryOf(states, o.value) === "triage")).map((o) => ({ value: o.value, label: o.label })),
			],
			}],
		},
		onEmit: only({
			RequestedPickRadio: ({ group, value }) => NewIssueDialogMessage.PickedChipValue({ key: group, value }),
		}),
	})
}

/** Where the issue starts: one of its team's templates fills its words and fields. */
const TemplateChip = (h: Html.H<NewIssueDialogMessage>, templates: ReadonlyArray<IssueTemplate>, current: string | null) => {
	if (templates.length === 0) return null
	const chosen = templates.find((t) => t.id === current)
	return Menu(h, {
		key: "chip:template",
		props: {
			label: chosen === undefined ? "Template" : `Template: ${chosen.name}`,
			size: "sm",
			entries: [{ _tag: "Radio", group: "template", label: "Start from", value: chosen?.id ?? NONE, options: [{ value: NONE, label: "No template" }, ...templates.map((t) => ({ value: t.id, label: t.name }))] }],
		},
		onEmit: only({ RequestedPickRadio: ({ value }) => NewIssueDialogMessage.PickedTemplate({ id: value }) }),
	})
}

const LabelsChip = (h: Html.H<NewIssueDialogMessage>, fields: ReadonlyArray<Property>, values: Readonly<Record<string, Value>>) => {
	const field = fields.find((f) => f.key === "labels")
	if (field === undefined) return null
	const current = Array.isArray(values["labels"]) ? values["labels"] : []
	const names = (field.options ?? []).filter((o) => current.includes(o.value)).map((o) => o.label)
	const entries: ReadonlyArray<MenuEntry> = (field.options ?? []).map((o) => ({ _tag: "Checkbox", value: o.value, label: o.label, checked: current.includes(o.value) }))
	return Menu(h, {
		key: "chip:labels",
		props: { label: names.length === 0 ? "Labels" : `Labels: ${names.join(", ")}`, size: "sm", entries },
		onEmit: only({
			RequestedToggle: ({ value, checked }) => NewIssueDialogMessage.ToggledLabel({ value, checked }),
		}),
	})
}

export const NewIssueDialog = NewIssueDialogNoDeps.pipe(Component.provide(
	Layer.mergeAll(ListIssues.layer, GetWorkspace.layer, CreateDraftIssue.layer).pipe(Layer.provide(IssuesLive)),
))
