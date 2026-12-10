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
import { Draft, isBlankDraft } from "../../../domain/Drafts.ts"
import { DiscardIssueDrafts, SaveIssueDraft } from "../writes.ts"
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
	/** ✕, Escape or a press outside: something typed is kept as a draft */
	ClickedCancel: {},
	/** Mod+Shift+S: keep it as a draft and close */
	PressedSaveDraft: {},
	SavedDraft: { id: Schema.String },
	/** the reopened draft's trash: throw it away and close */
	ClickedDiscardDraft: {},
	DiscardedDraft: {},
	PickedMode: { mode: Schema.Literals(["write", "ai"]) },
	CreatedWithAi: { keys: Schema.Array(Schema.String) },
})
type NewIssueDialogMessage = typeof NewIssueDialogMessage.Type

export const NewIssueDialogEvents = UiSchema.TaggedEnum({
	/** an issue was created; `more` when the dialog stays open for the next */
	RequestedCreate: { id: Schema.String, more: Schema.Boolean },
	/** closed: with nothing typed, or after what was typed is kept as a draft */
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

/** Keeps what's typed as a draft, replacing the one it was reopened from. */
const saveDraft = (model: { readonly draft: string | null; readonly title: string; readonly description: string; readonly values: Readonly<Record<string, Value>>; readonly template: string | null }) =>
	SaveIssueDraft.make({ save: { id: model.draft, title: model.title, body: model.description, values: model.values, template: model.template } })
		.pipe(Command.map((draft) => NewIssueDialogMessage.SavedDraft({ id: draft.id })))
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
	/** where the form stands: being edited, sent and waiting, refused with why, or closed and keeping a draft */
	status: UiSchema.TaggedEnum({ Editing: {}, Sending: {}, Refused: { reason: Schema.String }, Closing: {} }),
	/** the draft it was reopened from, which a save replaces and a create clears */
	draft: Schema.NullOr(Schema.String),
})

export const NewIssueDialogNoDeps = Html.component({
	name: "NewIssueDialog",
	props: Schema.Struct({ initialValues: Schema.Record(Schema.String, Value), draft: Schema.optional(Schema.NullOr(Draft)) }),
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
	init: ($) => {
		const draft = $.props.draft ?? null
		return {
			title: draft?.title ?? "", description: draft?.body ?? "", body: null, fresh: 0,
			values: draft === null ? $.props.initialValues : { ...$.props.initialValues, ...draft.values },
			template: draft?.template ?? null, createMore: false, mode: "write" as const, status: { _tag: "Editing" as const }, draft: draft?.id ?? null,
		}
	},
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
			const reset = $.evolve({ status: { _tag: "Editing" }, title: template?.title ?? "", description: template?.description ?? "", body: null, fresh: $.model.fresh + 1, draft: null })
			// a draft that became an issue is done with
			const posted = ($.model.draft === null ? reset : reset.run(DiscardIssueDrafts.make({ ids: [$.model.draft] }).pipe(Command.asNoop)))
				.send(ToastProvider, showToast({ id: `created:${id}`, title: `Created ${id}`, variant: "success" }))
				.emit(NewIssueDialogEvents.RequestedCreate({ id, more: $.model.createMore }))
			return $.model.createMore ? posted.run(HtmlCommand.focus(Title, silent)) : posted
		},
		FailedCreateDraftIssue: ($, { reason }) => $.evolve({ status: { _tag: "Refused", reason } }),
		ClickedCancel: ($) => {
			if ($.model.status._tag === "Closing") return $.model
			// nothing typed, or already on its way to being an issue: nothing to keep
			if (isBlankDraft({ title: $.model.title, body: $.model.description }) || $.model.status._tag === "Sending" || $.model.mode === "ai") return $.emit(NewIssueDialogEvents.RequestedClose())
			return $.evolve({ status: { _tag: "Closing" } }).run(saveDraft($.model))
		},
		PressedSaveDraft: ($) => (isBlankDraft({ title: $.model.title, body: $.model.description }) || ($.model.status._tag !== "Editing" && $.model.status._tag !== "Refused") ? $.model : $.evolve({ status: { _tag: "Closing" } }).run(saveDraft($.model))),
		SavedDraft: ($, { id }) =>
			$.send(ToastProvider, showToast({ id: `draft-saved:${id}`, title: "Kept in Drafts", variant: "success" })).emit(NewIssueDialogEvents.RequestedClose()),
		ClickedDiscardDraft: ($) => $.model.draft === null ? $.emit(NewIssueDialogEvents.RequestedClose())
			: $.evolve({ status: { _tag: "Closing" } }).run(DiscardIssueDrafts.make({ ids: [$.model.draft] }).pipe(Command.map(() => NewIssueDialogMessage.DiscardedDraft()))),
		DiscardedDraft: ($) => $.send(ToastProvider, showToast({ id: "draft-discarded", title: "Draft discarded" })).emit(NewIssueDialogEvents.RequestedClose()),
		PickedMode: ($, { mode }) => $.evolve({ mode }),
		CreatedWithAi: ($, { keys }) => $.send(ToastProvider, showToast({ id: `created:${keys.join(",")}`, title: keys.length === 1 ? `Created ${keys[0]} in triage` : `Created ${formatCount(keys.length, "issue")} in triage`, variant: "success" })),
	},
	view: (h, model) => {
		const workspace = AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace)
		const issues = AsyncResult.getOrElse(h.queries.issues, () => [])
		const fields = issueFieldsFor(workspace, issues)
		return Dialog(h, { open: model.status._tag !== "Closing", title: model.draft === null ? "New issue" : "Draft issue", onSubmit: NewIssueDialogMessage.SubmittedIssue(), size: "md", onOpenChange: () => NewIssueDialogMessage.ClickedCancel(), children: [
			// the nearest keydown handler takes the key, so this one also creates on Mod+Enter, as the dialog's form would
			DialogBody(h, [h.div.attrs(sx(styles.body)).on("keydown", HtmlKeyboard.shortcuts([
				{ key: "Enter", mod: true, whileTyping: true, message: NewIssueDialogMessage.SubmittedIssue() },
				{ key: "s", mod: true, shift: true, whileTyping: true, message: NewIssueDialogMessage.PressedSaveDraft() },
				{ key: "S", mod: true, shift: true, whileTyping: true, message: NewIssueDialogMessage.PressedSaveDraft() },
			]), { preventDefault: true }).children(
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
					model.draft !== null && Button(h, { emphasis: "ghost" }).attr("type", "button").on("click", NewIssueDialogMessage.ClickedDiscardDraft()).children("Discard draft"),
					Button(h).attrs({ type: "button", "aria-keyshortcuts": "Meta+Shift+S Control+Shift+S", title: isBlankDraft({ title: model.title, body: model.description }) ? undefined : "Keeps it in Drafts" }).on("click", NewIssueDialogMessage.ClickedCancel()).children(isBlankDraft({ title: model.title, body: model.description }) ? "Cancel" : "Save draft"),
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
	Layer.mergeAll(ListIssues.layer, GetWorkspace.layer, CreateDraftIssue.layer, SaveIssueDraft.layer, DiscardIssueDrafts.layer).pipe(Layer.provide(IssuesLive)),
))
