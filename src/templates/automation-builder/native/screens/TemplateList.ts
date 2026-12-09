import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Button } from "../../../../native/Button.ts"
import { only } from "../../../../Emit.ts"
import { Chip } from "../../../../native/Chip.ts"
import { Combobox } from "../../../../native/Picker.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { TextField } from "../../../../native/TextField.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import type { Folder, WorkflowTemplate } from "../../domain/Workflow.ts"
import { ListFolders } from "../../queries/ListFolders.ts"
import { ListTemplates } from "../../queries/ListTemplates.ts"
import { ReloadWorkflows } from "../../queries/Reload.ts"
import { WorkflowRoute } from "../../routes.ts"
import { ALL, matchesTemplate, TEAM, templateMeta } from "../../templateCards.ts"
import { RemoveTemplate, UseTemplate } from "../../writes.ts"
import { styles as shared } from "../parts.ts"

// Templates on a phone: the browser's page (../../pages/templates/TemplatesPage.ts) as a list.
// Search by name or app, narrow by category, pick the folder, and Use template opens the new draft.

const TemplateListMessage = UiSchema.TaggedEnum({
	UpdatedQuery: { query: Schema.String },
	PickedCategory: { category: Schema.String },
	PickedFolder: { folder: Schema.String },
	PressedUse: { id: Schema.String },
	PressedRemove: { id: Schema.String },
	PressedKeep: {},
	ConfirmedRemove: { id: Schema.String },
	SettledRemove: { refusal: Schema.NullOr(Schema.String) },
	Made: { id: Schema.String },
	PressedRetry: {},
})

const noGlyph = { _tag: "Text", text: "" } as const

const styles = themed((t) => ({
	body: { gap: t.space.md, paddingHorizontal: t.space.lg, paddingTop: t.space.lg },
	chips: { flexDirection: "row", flexWrap: "wrap", gap: t.space.xs },
	card: { gap: t.space.sm, padding: t.space.lg, borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	title: { ...t.type.body, fontWeight: t.weight.semibold, color: t.color.fg },
	description: { ...t.type.body, color: t.color.muted },
	meta: { ...t.type.meta, color: t.color.faint },
	control: { minHeight: t.density.control, justifyContent: "center", borderWidth: t.stroke.control, borderColor: t.color.controlLine, borderRadius: t.corner.control, backgroundColor: t.color.panel },
	actions: { flexDirection: "row", flexWrap: "wrap", gap: t.space.sm, marginTop: t.space.xs },
} as const))

export const TemplateList = Native.component({
	name: "TemplateList",
	props: Schema.Struct({ page: Schema.optional(PageProp) }),
	model: Schema.Struct({
		query: Schema.String, category: Schema.String, folder: Schema.NullOr(Schema.String), using: Schema.NullOr(Schema.String),
		removing: Schema.NullOr(Schema.Struct({ id: Schema.String, sending: Schema.Boolean })), notice: Schema.NullOr(Schema.String),
	}),
	message: TemplateListMessage,
	reads: { theme: themeSource },
	queries: {
		templates: { query: ListTemplates, args: () => ({}) },
		folders: { query: ListFolders, args: () => ({}) },
	},
}).make({
	init: () => ({ query: "", category: ALL, folder: null, using: null, removing: null, notice: null }),
	update: {
		UpdatedQuery: ($, { query }) => $.evolve({ query }),
		PickedCategory: ($, { category }) => $.evolve({ category }),
		PickedFolder: ($, { folder }) => $.evolve({ folder }),
		PressedUse: ($, { id }) => {
			const folder = $.model.folder ?? AsyncResult.getOrElse($.queries.folders, () => [] as ReadonlyArray<Folder>)[0]?.id ?? ""
			return $.model.using !== null ? $.model : $.evolve({ using: id }).run(UseTemplate.make({ template: id, folder }).pipe(
				Command.map((made) => TemplateListMessage.Made({ id: made.id })),
			))
		},
		Made: ($, { id }) => $.evolve({ using: null }).run(Router.push(WorkflowRoute, WorkflowRoute.Workflow({ params: { id } })).pipe(Command.asNoop)),
		PressedRetry: ($) => $.run(ReloadWorkflows.make()),
		PressedRemove: ($, { id }) => $.evolve({ removing: { id, sending: false }, notice: null }),
		PressedKeep: ($) => $.evolve({ removing: null }),
		ConfirmedRemove: ($, { id }) => $.model.removing?.sending === true ? $.model : $.evolve({ removing: { id, sending: true } }).run(RemoveTemplate.make({ template: id }).pipe(Command.match({
			onSuccess: () => TemplateListMessage.SettledRemove({ refusal: null }),
			onFailure: ({ reason }) => TemplateListMessage.SettledRemove({ refusal: reason }),
		}))),
		SettledRemove: ($, { refusal }) => $.evolve({ removing: null, notice: refusal ?? "Removed the template. Workflows made from it keep their steps." }),
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = { ...shared(theme), ...styles(theme) }
		const result = h.queries.templates
		if (!AsyncResult.isSuccess(result)) return h.view.style(s.screen).children(LargeTitle(h, h.props.page), QueryView(h, result, { label: "Loading templates", fill: true, retry: TemplateListMessage.PressedRetry(), ready: () => null }))
		const templates = result.value
		const folders = AsyncResult.getOrElse(h.queries.folders, () => [] as ReadonlyArray<Folder>)
		const folder = model.folder ?? folders[0]?.id
		const categories = [...new Set(templates.map((t) => t.category))]
		const shown = templates.filter(matchesTemplate(model.query, model.category))
		const card = (t: WorkflowTemplate) => h.view.key(t.id).style(s.card).prop("testID", `template-${t.id}`).children(
			h.text.style(s.title).prop("role", "heading").children(t.title),
			h.text.style(s.description).children(t.description),
			h.text.style(s.meta).children(`${t.apps.join(" · ")} · ${t.steps} steps${t.team === undefined ? "" : ` · ${templateMeta(t, String, "en-US")}`}`),
			h.view.style(s.actions).children(model.removing?.id === t.id ? [
				Button(h, { label: "Keep", size: "sm", emphasis: "soft", onPress: TemplateListMessage.PressedKeep() }),
				Button(h, { label: "Remove", size: "sm", tone: "danger", busy: model.removing.sending, busyLabel: "Removing…", testID: `remove-${t.id}`, onPress: TemplateListMessage.ConfirmedRemove({ id: t.id }) }),
			] : [Button(h, {
				label: "Use template",
				size: "sm", emphasis: "soft",
				busy: model.using === t.id, busyLabel: "Making…",
				disabled: model.using !== null && model.using !== t.id,
				testID: `use-${t.id}`,
				onPress: TemplateListMessage.PressedUse({ id: t.id }),
			}), t.team?.canRemove === true && Button(h, { label: "Remove…", size: "sm", emphasis: "ghost", testID: `ask-remove-${t.id}`, onPress: TemplateListMessage.PressedRemove({ id: t.id }) })]),
		)
		return h.scroll.style(s.screen).contentContainerStyle(s.content).prop("testID", "templates").pipe(pageScroll(h, h.props.page)).children(
			LargeTitle(h, h.props.page),
			h.view.style(s.body).children(
				TextField(h, {
					key: "search", label: "Search templates", value: model.query, placeholder: "Search by name or app",
					returnKey: "search", autoCapitalize: "none", onChange: (query) => TemplateListMessage.UpdatedQuery({ query }),
				}),
				categories.length > 1 && h.view.style(s.chips).prop("role", "radiogroup").prop("accessibilityLabel", "Category").children(
					...[ALL, ...(templates.some((t) => t.team !== undefined) ? [TEAM] : []), ...categories].map((c) => Chip(h, { label: c === ALL ? "All" : c === TEAM ? "From your team" : c, selected: model.category === c, onPress: TemplateListMessage.PickedCategory({ category: c }) }).key(c === ALL ? "all" : c)),
				),
				folders.length > 1 && h.view.style(s.control).children(Combobox(h, {
					key: "folder",
					props: { name: "Add to folder", options: folders.map((f) => ({ value: f.id, label: `Add to ${f.name}`, glyph: noGlyph })), selected: folder ?? "", empty: { value: "", label: "Choose a folder", glyph: noGlyph } },
					onEmit: only({ RequestedChange: ({ value }) => TemplateListMessage.PickedFolder({ folder: value }) }),
				})),
				model.notice !== null && h.text.style(s.description).prop("role", "status").children(model.notice),
				shown.length === 0
					? EmptyState(h, { title: "No templates match", hint: "Try an app’s name, such as Help Desk.", actions: Button(h, { label: "Clear search", size: "sm", onPress: TemplateListMessage.UpdatedQuery({ query: "" }) }) })
					: h.view.style({ gap: theme.space.md }).children(...shown.map(card)),
			),
		)
	},
})
